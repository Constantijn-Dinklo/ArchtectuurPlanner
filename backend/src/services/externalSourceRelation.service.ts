import { NextFunction, Response } from "express";

import { AuthenticatedRequest, getUser, UserJwtPayload } from "../middelware";
import InformationObject from "../models/information/informationObject.models";
import Api from "../models/api.model";
import ResourceFieldRelation from "../models/information/resourceFieldRelation.model";
import ResourceObjectRelation from "../models/information/resourceObjectRelation.model";
import { IResource } from "../models/resource.model";
import { getChildRule, getReceivingSlot, isHolder, RESOURCE_TYPES, ResourceType } from "../types/resource.type";
import { findResources, getSlotIds, syncSlotsWithRelations } from "./resource.service";
import { getPartConnections } from "./connection.service";
import { Connection, getConnectionKindRule } from "../types/connection.type";

// External elements are black boxes, so what they provide and receive is filled in here as far as the connections
// show it. Relations are only added, never taken away, except when they cannot be right:
// - from an external element: what it provides reaches every resource it is connected to that takes it in, in the slot
//   of its type that receives (the input of an application or script, what a table or file contains). A resource
//   that only holds fields (a table) also takes in the fields inside a provided object. A connection to a database
//   or file location reaches the tables or files that are connected through it
// - to an external element through an api connection: everything the api carries, from the owner of the api
// - a relation from an external element for information it no longer provides is removed
// A relation is only added when there is none yet between the two for that information, however it was made.

type Kind = 'field' | 'object';

interface DesiredRelation {
    kind: Kind;
    informationId: string;
    sourceId: string;
    sourceType: ResourceType;
    targetId: string;
    targetType: ResourceType;
    connectionId: string;
}

function relationKey(relation: Pick<DesiredRelation, 'kind' | 'informationId' | 'sourceId' | 'targetId'>) {
    return `${relation.kind}|${relation.informationId}|${relation.sourceId}|${relation.targetId}`;
}

export async function syncExternalSourceRelations(user: Pick<UserJwtPayload, 'environmentId'>) {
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
        ...await getRelationsFromExternals(environmentId, externals, resources, [...connections.values()]),
        ...await getApiRelationsToExternals(environmentId, externalIds, resources, [...connections.values()])
    ];

    const present = await getPresentKeys(environmentId, desired);
    for(const relation of desired) {
        const key = relationKey(relation);
        if(present.has(key)) continue;
        present.add(key);

        const fields = {
            environmentId,
            sourceResourceId: relation.sourceId,
            sourceResourceType: relation.sourceType,
            targetResourceId: relation.targetId,
            targetResourceType: relation.targetType,
            connectionId: relation.connectionId
        };
        if(relation.kind === 'field') await ResourceFieldRelation.create({ ...fields, informationFieldId: relation.informationId });
        else await ResourceObjectRelation.create({ ...fields, informationObjectId: relation.informationId });
        changedTargetIds.add(relation.targetId);
    }

    // What external elements receive follows the relations to them
    for(const targetId of changedTargetIds) {
        await syncSlotsWithRelations(user, targetId);
    }
}

// What an external element provides: its fields and objects, and the fields inside those objects
async function getProvided(environmentId: string, external: IResource) {
    const objectIds = getSlotIds(external, 'provides', 'object');
    const objects = await InformationObject.find({ environmentId, _id: { $in: objectIds } });
    return {
        fieldIds: getSlotIds(external, 'provides', 'field'),
        objectIds,
        fieldIdsInObjects: objects.flatMap((object) => object.informationFieldIds.map((id) => id.toString()))
    };
}

// An external element can only pass on what it provides: a field directly or inside a provided object
async function removeWhatIsNotProvided(environmentId: string, externals: IResource[]) {
    for(const external of externals) {
        const provided = await getProvided(environmentId, external);
        const fromExternal = { environmentId, sourceResourceId: external._id };
        await ResourceFieldRelation.deleteMany({ ...fromExternal, informationFieldId: { $nin: [...provided.fieldIds, ...provided.fieldIdsInObjects] } });
        await ResourceObjectRelation.deleteMany({ ...fromExternal, informationObjectId: { $nin: provided.objectIds } });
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
async function getRelationsFromExternals(environmentId: string, externals: IResource[], resources: IResource[], connections: Connection[]): Promise<DesiredRelation[]> {
    const externalIds = externals.map((external) => external._id.toString());
    // A connection of which it is not chosen yet how it goes carries nothing
    const links = connections.filter((connection) =>
        externalIds.includes(connection.source.id) && connection.target.type !== 'external' && getConnectionKindRule(connection.kind).carriesInformation
    );

    const desired: DesiredRelation[] = [];
    for(const link of links) {
        const external = externals.find((external) => external._id.toString() === link.source.id)!;
        const target = resources.find((resource) => resource._id.toString() === link.target.id);
        if(!target) continue;
        const provided = await getProvided(environmentId, external);
        const from = { sourceId: link.source.id, sourceType: 'external' as ResourceType, connectionId: link.id };

        for(const holder of getReachedHolders(target, resources)) {
            const slot = getReceivingSlot(holder.type);
            if(!slot) continue;
            const to = { targetId: holder._id.toString(), targetType: holder.type };
            // A resource that only holds fields takes in the fields inside a provided object as well
            const fieldIdsInReach = RESOURCE_TYPES[holder.type].onlyFields
                ? [...provided.fieldIds, ...provided.fieldIdsInObjects]
                : provided.fieldIds;

            getSlotIds(holder, slot, 'field').filter((id) => fieldIdsInReach.includes(id))
                .forEach((informationId) => desired.push({ ...from, ...to, kind: 'field', informationId }));
            getSlotIds(holder, slot, 'object').filter((id) => provided.objectIds.includes(id))
                .forEach((informationId) => desired.push({ ...from, ...to, kind: 'object', informationId }));
        }
    }
    return desired;
}

// An api connection to an external element carries everything its api carries
async function getApiRelationsToExternals(environmentId: string, externalIds: string[], resources: IResource[], connections: Connection[]): Promise<DesiredRelation[]> {
    const apiConnections = connections.flatMap((connection) =>
        connection.kind === 'api' && externalIds.includes(connection.target.id) ? [connection] : []
    );
    const apis = await Api.find({ environmentId, _id: { $in: apiConnections.map((connection) => connection.apiId) } });

    const desired: DesiredRelation[] = [];
    for(const connection of apiConnections) {
        const api = apis.find((api) => api._id.toString() === connection.apiId);
        if(!api) continue;

        const ends = {
            sourceId: connection.source.id,
            sourceType: resources.find((resource) => resource._id.toString() === connection.source.id)?.type ?? 'application',
            targetId: connection.target.id,
            targetType: 'external' as ResourceType,
            connectionId: connection.id
        };
        api.informationFieldIds.forEach((id) => desired.push({ ...ends, kind: 'field', informationId: id.toString() }));
        api.informationObjectIds.forEach((id) => desired.push({ ...ends, kind: 'object', informationId: id.toString() }));
    }
    return desired;
}

// Relations between the same resources for the same information, however they were added
async function getPresentKeys(environmentId: string, candidates: DesiredRelation[]) {
    const present = new Set<string>();
    if(!candidates.length) return present;

    const ends = {
        environmentId,
        sourceResourceId: { $in: candidates.map((relation) => relation.sourceId) },
        targetResourceId: { $in: candidates.map((relation) => relation.targetId) }
    };
    for(const relation of await ResourceFieldRelation.find(ends)) {
        present.add(relationKey({ kind: 'field', informationId: relation.informationFieldId.toString(), sourceId: relation.sourceResourceId.toString(), targetId: relation.targetResourceId.toString() }));
    }
    for(const relation of await ResourceObjectRelation.find(ends)) {
        present.add(relationKey({ kind: 'object', informationId: relation.informationObjectId.toString(), sourceId: relation.sourceResourceId.toString(), targetId: relation.targetResourceId.toString() }));
    }
    return present;
}

// For the routes that change what external elements provide, what resources take in or carry, or how they are
// connected: after a successful change the relations of external elements are brought up to date, before the
// response is sent
export function keepExternalSourceRelationsInSync(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    if(req.method === 'GET') return next();

    const json = res.json.bind(res);
    res.json = ((body: any) => {
        if(res.statusCode >= 400) return json(body);

        syncExternalSourceRelations(getUser(req))
            .catch((err) => console.error('Syncing the relations of external elements failed:', err.message))
            .finally(() => json(body));
        return res;
    }) as Response['json'];

    next();
}
