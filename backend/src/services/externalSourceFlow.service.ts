import { NextFunction, Response } from "express";

import { AuthenticatedRequest, getUser, UserJwtPayload } from "../middelware";
import InformationObject from "../models/information/informationObject.models";
import Api from "../models/api.model";
import FieldFlow from "../models/information/fieldFlow.model";
import ObjectFlow from "../models/information/objectFlow.model";
import { IResource } from "../models/resource.model";
import { DataSection, getChildRule, getReceivingDataSection, getSendingDataSections, isHolder, isOnlyFields } from "../types/resource.type";
import { findResources, getDataSectionIds, syncDataSectionsWithFlows } from "./resource.service";
import { getPartConnections } from "./connection.service";
import { Connection, getConnectionKindRule } from "../types/connection.type";

// External elements are black boxes, so what they provide and receive is filled in here as far as the connections
// show it. Flows are only added, never taken away, except when they cannot be right:
// - from an external element: what it provides reaches every resource it is connected to that takes it in, in the data section
//   of its type that receives (the input of an application or script, what a table or file contains). A resource
//   that only holds fields (a table) also takes in the fields inside a provided object. A connection to a database
//   or file location reaches the tables or files that are connected through it
// - to an external element through an api connection: everything the api carries, from the owner of the api
// - a flow from an external element for information it no longer provides is removed
// A flow is only added when there is none yet between the two for that information, however it was made.

type Kind = 'field' | 'object';

interface DesiredFlow {
    kind: Kind;
    informationId: string;
    sourceId: string;
    sourceDataSection: DataSection;
    targetId: string;
    targetDataSection: DataSection;
    connectionId: string;
}

function flowKey(flow: Pick<DesiredFlow, 'kind' | 'informationId' | 'sourceId' | 'targetId'>) {
    return `${flow.kind}|${flow.informationId}|${flow.sourceId}|${flow.targetId}`;
}

export async function syncExternalSourceFlows(user: Pick<UserJwtPayload, 'environmentId'>) {
    const environmentId = user.environmentId;
    const resources = await findResources(user);
    const externals = resources.filter((resource) => resource.type === 'external');
    if(!externals.length) return;
    const externalIds = externals.map((external) => external._id.toString());
    const changedTargetIds = new Set<string>();

    await removeWhatIsNotProvided(environmentId, externals);

    const connections = new Map<string, Connection>();
    for(const externalId of externalIds) {
        for(const connection of await getPartConnections(user, externalId)) connections.set(connection.id, connection);
    }
    const desired = [
        ...await getFlowsFromExternals(environmentId, externals, resources, [...connections.values()]),
        ...await getApiFlowsToExternals(environmentId, externalIds, resources, [...connections.values()])
    ];

    const present = await getPresentKeys(environmentId, desired);
    for(const flow of desired) {
        const key = flowKey(flow);
        if(present.has(key)) continue;
        present.add(key);

        const fields = {
            environmentId,
            source: { resourceId: flow.sourceId, dataSection: flow.sourceDataSection },
            target: { resourceId: flow.targetId, dataSection: flow.targetDataSection },
            connectionId: flow.connectionId
        };
        if(flow.kind === 'field') await FieldFlow.create({ ...fields, informationFieldId: flow.informationId });
        else await ObjectFlow.create({ ...fields, informationObjectId: flow.informationId });
        changedTargetIds.add(flow.targetId);
    }

    // What external elements receive follows the flows to them
    for(const targetId of changedTargetIds) {
        await syncDataSectionsWithFlows(user, targetId);
    }
}

// What an external element provides: its fields and objects, and the fields inside those objects
async function getProvided(environmentId: string, external: IResource) {
    const objectIds = getDataSectionIds(external, 'provides', 'object');
    const objects = await InformationObject.find({ environmentId, _id: { $in: objectIds } });
    return {
        fieldIds: getDataSectionIds(external, 'provides', 'field'),
        objectIds,
        fieldIdsInObjects: objects.flatMap((object) => object.informationFieldIds.map((id) => id.toString()))
    };
}

// An external element can only pass on what it provides: a field directly or inside a provided object
async function removeWhatIsNotProvided(environmentId: string, externals: IResource[]) {
    for(const external of externals) {
        const provided = await getProvided(environmentId, external);
        const fromExternal = { environmentId, 'source.resourceId': external._id };
        await FieldFlow.deleteMany({ ...fromExternal, informationFieldId: { $nin: [...provided.fieldIds, ...provided.fieldIdsInObjects] } });
        await ObjectFlow.deleteMany({ ...fromExternal, informationObjectId: { $nin: provided.objectIds } });
    }
}

// The resources a connection reaches: its target when that holds information, and the resources inside it that are
// connected through it (the tables of a database, the files of a file location)
function getReachedHolders(target: IResource, resources: IResource[]) {
    const inside = resources.filter((resource) =>
        resource.parentId?.toString() === target._id.toString() && getChildRule(target.type, resource.type)?.connectedThroughParent
    );
    return [...(isHolder(target.type) ? [target] : []), ...inside];
}

// What the external elements provide reaches the resources they are connected to
async function getFlowsFromExternals(environmentId: string, externals: IResource[], resources: IResource[], connections: Connection[]): Promise<DesiredFlow[]> {
    const externalIds = externals.map((external) => external._id.toString());
    // A connection of which it is not chosen yet how it goes carries nothing
    const links = connections.filter((connection) =>
        externalIds.includes(connection.source.id) && connection.target.type !== 'external' && getConnectionKindRule(connection.kind).carriesInformation
    );

    const desired: DesiredFlow[] = [];
    for(const link of links) {
        const external = externals.find((external) => external._id.toString() === link.source.id)!;
        const target = resources.find((resource) => resource._id.toString() === link.target.id);
        if(!target) continue;
        const provided = await getProvided(environmentId, external);
        const sourceDataSection = getSendingDataSections('external')[0];
        if(!sourceDataSection) continue;
        const from = { sourceId: link.source.id, sourceDataSection, connectionId: link.id };

        for(const holder of getReachedHolders(target, resources)) {
            const dataSection = getReceivingDataSection(holder.type);
            if(!dataSection) continue;
            const to = { targetId: holder._id.toString(), targetDataSection: dataSection };
            // A resource that only holds fields takes in the fields inside a provided object as well
            const fieldIdsInReach = isOnlyFields(holder.type, dataSection)
                ? [...provided.fieldIds, ...provided.fieldIdsInObjects]
                : provided.fieldIds;

            getDataSectionIds(holder, dataSection, 'field').filter((id) => fieldIdsInReach.includes(id))
                .forEach((informationId) => desired.push({ ...from, ...to, kind: 'field', informationId }));
            getDataSectionIds(holder, dataSection, 'object').filter((id) => provided.objectIds.includes(id))
                .forEach((informationId) => desired.push({ ...from, ...to, kind: 'object', informationId }));
        }
    }
    return desired;
}

// An api connection to an external element carries everything its api carries
async function getApiFlowsToExternals(environmentId: string, externalIds: string[], resources: IResource[], connections: Connection[]): Promise<DesiredFlow[]> {
    const apiConnections = connections.flatMap((connection) =>
        connection.kind === 'api' && externalIds.includes(connection.target.id) ? [connection] : []
    );
    const apis = await Api.find({ environmentId, _id: { $in: apiConnections.map((connection) => connection.apiId) } });

    const desired: DesiredFlow[] = [];
    for(const connection of apiConnections) {
        const api = apis.find((api) => api._id.toString() === connection.apiId);
        if(!api) continue;

        // From where the owner sends what the api carries, into what the external element receives
        const ownerType = resources.find((resource) => resource._id.toString() === connection.source.id)?.type;
        const sourceDataSection = ownerType && getSendingDataSections(ownerType)[0];
        const targetDataSection = getReceivingDataSection('external');
        if(!sourceDataSection || !targetDataSection) continue;
        const ends = {
            sourceId: connection.source.id,
            sourceDataSection,
            targetId: connection.target.id,
            targetDataSection,
            connectionId: connection.id
        };
        api.informationFieldIds.forEach((id) => desired.push({ ...ends, kind: 'field', informationId: id.toString() }));
        api.informationObjectIds.forEach((id) => desired.push({ ...ends, kind: 'object', informationId: id.toString() }));
    }
    return desired;
}

// Flows between the same resources for the same information, however they were added
async function getPresentKeys(environmentId: string, candidates: DesiredFlow[]) {
    const present = new Set<string>();
    if(!candidates.length) return present;

    const ends = {
        environmentId,
        'source.resourceId': { $in: candidates.map((flow) => flow.sourceId) },
        'target.resourceId': { $in: candidates.map((flow) => flow.targetId) }
    };
    for(const flow of await FieldFlow.find(ends)) {
        present.add(flowKey({ kind: 'field', informationId: flow.informationFieldId.toString(), sourceId: flow.source.resourceId.toString(), targetId: flow.target.resourceId.toString() }));
    }
    for(const flow of await ObjectFlow.find(ends)) {
        present.add(flowKey({ kind: 'object', informationId: flow.informationObjectId.toString(), sourceId: flow.source.resourceId.toString(), targetId: flow.target.resourceId.toString() }));
    }
    return present;
}

// For the routes that change what external elements provide, what resources take in or carry, or how they are
// connected: after a successful change the flows of external elements are brought up to date, before the
// response is sent
export function keepExternalSourceFlowsInSync(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if(req.method === 'GET') return next();

    const json = res.json.bind(res);
    res.json = ((body: any) => {
        if(res.statusCode >= 400) return json(body);

        syncExternalSourceFlows(getUser(req))
            .catch((err) => console.error('Syncing the flows of external elements failed:', err.message))
            .finally(() => json(body));
        return res;
    }) as Response['json'];

    next();
}
