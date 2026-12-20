import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import Resource, { EDITABLE_FIELDS, getEmptyDataSections, IEntry, IResource, RESOURCE_MODELS } from "../models/resource.model";
import ViewNode from "../models/canvas/viewNode.model";
import Api from "../models/api.model";
import InformationField from "../models/information/informationField.model";
import InformationObject from "../models/information/informationObject.models";
import InformationFlow from "../models/information/informationFlow.model";
import {
    describeType,
    getChildRule,
    getParentTypes,
    getDataSectionNames,
    getDataSectionRule,
    hasDataSection,
    isOnlyFields,
    isResourceType,
    RESOURCE_TYPES,
    ResourceType,
    DataSection,
    DATA_SECTION_NAMES
} from "../types/resource.type";
import { Kind } from "../types/information.type";
import { createInformationField } from "./resourceField.service";
import { createInformationObject } from "./resourceObject.service";
import { deletePartConnections, getPartConnections } from "./connection.service";
import { createFlow, FlowEndToCreate } from "./informationFlow.service";

// The only place that creates, changes and removes resources, and the information in their data sections. What a type of
// resource can do comes from the type table (types/resource.type.ts)

type User = Pick<UserJwtPayload, 'environmentId'>;

// The view node types of the canvas: a resource inside another one (a script, a file, a table) is a component there
const OWN_VIEW_NODE_TYPES: ResourceType[] = ['application', 'database', 'fileLocation', 'server', 'external'];

// <-- Reading -->

export async function findResource(user: User, resourceId: string) {
    if(!Types.ObjectId.isValid(resourceId)) return null;
    return Resource.findOne({ _id: resourceId, environmentId: user.environmentId });
}

async function getExistingResource(user: User, resourceId: string) {
    const resource = await findResource(user, resourceId);
    if(!resource) throw new Error("Resource not found");
    return resource;
}

export async function getResourceType(user: User, resourceId: string): Promise<ResourceType | undefined> {
    return (await findResource(user, resourceId))?.type;
}

export async function findResources(user: User, filter: Record<string, unknown> = {}) {
    return Resource.find({ environmentId: user.environmentId, ...filter });
}

// The resources inside these resources, and the ones inside those, and so on
export async function getDescendantIds(user: User, resourceIds: string[]) {
    const descendantIds: string[] = [];
    let parentIds = resourceIds;
    while(parentIds.length) {
        const children = await Resource.find({ environmentId: user.environmentId, parentId: { $in: parentIds } }, { _id: 1 });
        parentIds = children.map((child) => child._id.toString()).filter((id) => !descendantIds.includes(id));
        descendantIds.push(...parentIds);
    }
    return descendantIds;
}

// The entries in a data section of a resource
export function getEntries(resource: IResource, dataSection: DataSection): IEntry[] {
    return [...resource.information?.[dataSection] ?? []];
}

export function isEntryOf(entry: IEntry, kind: Kind, informationId: string) {
    return entry.kind === kind && entry.informationId.toString() === informationId;
}

// The ids of the information in all these data sections of a resource, each once
export function getDataSectionsIds(resource: IResource, dataSections: readonly DataSection[], kind: Kind): string[] {
    const entries = dataSections.flatMap((dataSection) => getEntries(resource, dataSection));
    return [...new Set(entries.filter((entry) => entry.kind === kind).map((entry) => entry.informationId.toString()))];
}

// The entry in the data section that has the information: the information itself, or for a field an object it is in.
// entryId: only that entry
export async function findHoldingEntry(user: User, resource: IResource, dataSection: DataSection, kind: Kind, informationId: string, entryId?: string | null) {
    const entries = getEntries(resource, dataSection).filter((entry) => !entryId || entry.entryId.toString() === entryId);
    const own = entries.find((entry) => isEntryOf(entry, kind, informationId));
    if(own || kind === 'object') return own;

    const objects = await InformationObject.find({
        environmentId: user.environmentId,
        _id: { $in: entries.filter((entry) => entry.kind === 'object').map((entry) => entry.informationId) },
        informationFieldIds: informationId
    });
    return entries.find((entry) => objects.some((object) => isEntryOf(entry, 'object', object._id.toString())));
}

// The information fields and objects resources refer to, so the frontend can resolve them
async function getReferencedInformation(user: User, resources: IResource[]) {
    const informationObjects = await InformationObject.find({
        _id: { $in: resources.flatMap((resource) => getDataSectionsIds(resource, DATA_SECTION_NAMES, 'object')) },
        environmentId: user.environmentId
    });
    const informationFields = await InformationField.find({
        _id: {
            $in: [
                ...resources.flatMap((resource) => getDataSectionsIds(resource, DATA_SECTION_NAMES, 'field')),
                ...informationObjects.flatMap((object) => object.informationFieldIds)
            ]
        },
        environmentId: user.environmentId
    });
    return { informationFields, informationObjects };
}

async function withInformation(user: User, resource: IResource | null) {
    if(!resource) throw new Error("Resource not found");
    const { informationFields, informationObjects } = await getReferencedInformation(user, [resource]);
    return { resource, informationFields, informationObjects };
}

export async function getResources(user: User) {
    const resources = await findResources(user);
    const { informationFields, informationObjects } = await getReferencedInformation(user, resources);
    return { resources, informationFields, informationObjects };
}

// <-- Where a resource can be -->

// The parent has to be able to hold the type; a type that cannot be on its own needs a parent
async function checkParent(user: User, type: ResourceType, parentId: string | null) {
    const rule = RESOURCE_TYPES[type];
    if(!parentId) {
        if(!rule.standalone) {
            const parents = getParentTypes(type).map((parentType) => describeType(parentType));
            throw new Error(`${describeType(type, true)} has to be inside ${parents.join(' or ')}`);
        }
        return null;
    }
    const parent = await findResource(user, parentId);
    if(!parent) throw new Error("The resource it goes into does not exist");
    if(!getChildRule(parent.type, type)) throw new Error(`${describeType(parent.type, true)} cannot hold ${describeType(type)}`);
    return parent;
}

// <-- Changing -->

// A new resource gets a node on the canvas: at a random place, or just below the resource it is inside of
export async function createResource(user: User, body: any) {
    const type = body?.type;
    if(!isResourceType(type)) throw new Error("Unknown type of resource");
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if(!name) throw new Error(`${describeType(type, true)} needs a name`);
    const parent = await checkParent(user, type, body.parentId ?? null);

    const ownFields = Object.fromEntries(EDITABLE_FIELDS[type].filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
    const resource = await new RESOURCE_MODELS[type]({
        ...ownFields,
        environmentId: user.environmentId,
        name,
        parentId: parent?._id ?? null,
        information: getEmptyDataSections(type)
    }).save();

    const parentNode = parent ? await ViewNode.findOne({ environmentId: user.environmentId, entityId: parent._id }) : null;
    const siblings = parent ? await Resource.countDocuments({ environmentId: user.environmentId, parentId: parent._id }) : 0;
    const viewNode = await new ViewNode({
        environmentId: user.environmentId,
        viewId: body.viewId ?? parentNode?.viewId,
        entityId: resource._id,
        entityType: OWN_VIEW_NODE_TYPES.includes(type) ? type : 'component',
        position: parentNode
            ? { x: parentNode.position.x + (siblings - 1) * 170, y: parentNode.position.y + 160 }
            : { x: Math.random() * 400, y: Math.random() * 400 }
    }).save();

    return { resource, viewNode };
}

// The name, the description and the fields of its type. Where it is and its information have their own functions
export async function updateResource(user: User, resourceId: string, body: any) {
    const existing = await getExistingResource(user, resourceId);
    const patch: Record<string, unknown> = {};
    if(body?.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if(!name) throw new Error(`${describeType(existing.type, true)} needs a name`);
        patch.name = name;
    }
    if(body?.description !== undefined) patch.description = body.description;
    for(const key of EDITABLE_FIELDS[existing.type]) {
        if(body?.[key] !== undefined) patch[key] = body[key];
    }

    const resource = await RESOURCE_MODELS[existing.type].findOneAndUpdate(
        { _id: resourceId, environmentId: user.environmentId },
        { $set: patch },
        { returnDocument: 'after', runValidators: true }
    );
    return withInformation(user, resource);
}

// Moves the resource into another one, or out of it (parentId null)
export async function setResourceParent(user: User, resourceId: string, parentId: string | null) {
    const resource = await getExistingResource(user, resourceId);
    if(parentId === resourceId || (parentId && (await getDescendantIds(user, [resourceId])).includes(parentId))) {
        throw new Error("A resource cannot be inside itself");
    }
    const parent = await checkParent(user, resource.type, parentId);
    resource.parentId = parent?._id as any ?? null;
    await resource.save();
    return resource;
}

// A resource that can be on its own cannot be removed while it is still connected, or while it holds resources that
// can be on their own (a server with its applications). Everything else goes with it: the resources inside it that
// cannot be on their own (the scripts and endpoints of an application, the tables of a database), and their
// connections, flows and apis
export async function deleteResource(user: UserJwtPayload, resourceId: string) {
    const resource = await getExistingResource(user, resourceId);
    const rule = RESOURCE_TYPES[resource.type];

    if(rule.standalone) {
        const connections = await getPartConnections(user, resourceId);
        if(connections.length) {
            return {
                status: 409,
                success: false,
                message: `Cannot delete ${describeType(resource.type)} because it is still connected`,
                dependencies: { connections: connections.map((connection) => ({ id: connection.id })) }
            };
        }
        const standaloneChildren = (await findResources(user, { parentId: resourceId }))
            .filter((child) => RESOURCE_TYPES[child.type].standalone);
        if(standaloneChildren.length) {
            return {
                status: 409,
                success: false,
                message: `Cannot delete ${describeType(resource.type)} because it still holds ${standaloneChildren.map((child) => child.name).join(', ')}`,
                dependencies: { resources: standaloneChildren.map((child) => ({ id: child._id.toString() })) }
            };
        }
    }

    const removedIds = [resourceId, ...await getDescendantIds(user, [resourceId])];
    const viewNodes = await ViewNode.find({ environmentId: user.environmentId, entityId: { $in: removedIds } });
    await ViewNode.deleteMany({ environmentId: user.environmentId, entityId: { $in: removedIds } });
    await Resource.deleteMany({ environmentId: user.environmentId, _id: { $in: removedIds } });
    await removeResourceFlows(user, removedIds);

    return {
        status: 200,
        success: true,
        message: `${RESOURCE_TYPES[resource.type].label} ${resource.name} was deleted`,
        resourceId,
        removedIds,
        viewNodeId: viewNodes.find((viewNode) => viewNode.entityId.toString() === resourceId)?._id.toString(),
        viewNodeIds: viewNodes.map((viewNode) => viewNode._id.toString())
    };
}

// The resources were removed: so are their apis, connections and flows. Information that had one of
// them as its source has no source anymore. What external elements receive follows the flows that are left
export async function removeResourceFlows(user: User, resourceIds: string[]) {
    if(!resourceIds.length) return;

    await Api.deleteMany({ environmentId: user.environmentId, applicationId: { $in: resourceIds } });
    await deletePartConnections(user, resourceIds);

    const touchingResources = {
        environmentId: user.environmentId,
        $or: [
            { 'source.resourceId': { $in: resourceIds } },
            { 'target.resourceId': { $in: resourceIds } }
        ]
    };
    const targetIds = new Set((await InformationFlow.distinct('target.resourceId', touchingResources)).map((id) => String(id)));

    await InformationFlow.deleteMany(touchingResources);

    const sourcedHere = {
        environmentId: user.environmentId,
        $or: [{ 'source.resourceId': { $in: resourceIds } }, { 'source.componentId': { $in: resourceIds } }]
    };
    await InformationField.updateMany(sourcedHere, { $set: { source: null } });
    await InformationObject.updateMany(sourcedHere, { $set: { source: null } });

    for(const targetId of targetIds) {
        if(!resourceIds.includes(targetId)) await syncDataSectionsWithFlows(user, targetId);
    }
}

// <-- The information in the data sections of a resource -->

function checkDataSection(resource: IResource, dataSection: unknown, kind: Kind): DataSection {
    const names = getDataSectionNames(resource.type);
    if(!names.includes(dataSection as DataSection)) {
        throw new Error(names.length
            ? `${describeType(resource.type, true)} holds information in: ${names.join(', ')}`
            : `${describeType(resource.type, true)} holds no information itself`);
    }
    if(kind === 'object' && isOnlyFields(resource.type, dataSection as DataSection)) throw new Error(`${describeType(resource.type, true)} only holds fields: add the fields of the object instead`);
    return dataSection as DataSection;
}

async function pushEntry(user: User, resourceId: string, dataSection: DataSection, kind: Kind, informationId: string) {
    const entryId = new Types.ObjectId();
    await Resource.updateOne(
        { _id: resourceId, environmentId: user.environmentId },
        { $push: { [`information.${dataSection}`]: { entryId, kind, informationId: new Types.ObjectId(informationId) } } }
    );
    return entryId.toString();
}

async function hasArrivingFlow(user: User, entry: IEntry) {
    return !!(await InformationFlow.exists({ environmentId: user.environmentId, 'target.entryId': entry.entryId, informationId: entry.informationId }));
}

// The entry a new flow arrives at. Information that is there without a flow gets the flow, and a data section that
// stores information once keeps its one entry (oneEntryPerInformation); otherwise the flow brings an entry of its own
export async function getArrivalEntry(user: User, resource: IResource, dataSection: DataSection, kind: Kind, informationId: string) {
    const storedOnce = getDataSectionRule(resource.type, dataSection).oneEntryPerInformation;
    for(const entry of getEntries(resource, dataSection).filter((candidate) => isEntryOf(candidate, kind, informationId))) {
        if(storedOnce || !(await hasArrivingFlow(user, entry))) return entry.entryId.toString();
    }
    return pushEntry(user, resource._id.toString(), dataSection, kind, informationId);
}

// Puts the information in the data section, when it is not in there yet. A resource that only holds fields gets the
// fields of an object instead
export async function addToDataSection(user: User, resourceId: string, dataSection: DataSection, kind: Kind, informationId: string) {
    const resource = await findResource(user, resourceId);
    if(!resource || !hasDataSection(resource.type, dataSection)) return;

    const toField = kind === 'object' && isOnlyFields(resource.type, dataSection);
    const ids = toField
        ? ((await InformationObject.findOne({ _id: informationId, environmentId: user.environmentId }))?.informationFieldIds ?? []).map((id) => id.toString())
        : [informationId];
    const entryKind = toField ? 'field' : kind;
    const present = getDataSectionsIds(resource, [dataSection], entryKind);
    for(const id of ids) {
        if(!present.includes(id)) await pushEntry(user, resourceId, dataSection, entryKind, id);
    }
}

async function pullEntries(user: User, resourceId: string, dataSection: DataSection, entryIds: Types.ObjectId[]) {
    await Resource.updateOne(
        { _id: resourceId, environmentId: user.environmentId },
        { $pull: { [`information.${dataSection}`]: { entryId: { $in: entryIds } } } }
    );
}

// What a resource no longer holds in a data section, no longer flows into or out of it. The connections stay, and so
// does the information that a flow from there brought further: it warns there that nothing brings it any more
export async function removeEntry(user: User, resourceId: string, dataSection: DataSection, entryId: string) {
    await pullEntries(user, resourceId, dataSection, [new Types.ObjectId(entryId)]);
    await InformationFlow.deleteMany({
        environmentId: user.environmentId,
        $or: [{ 'source.entryId': entryId }, { 'target.entryId': entryId }]
    });
}

// A flow stopped arriving at the entry. Without any other flow the entry goes as well, in a data section that does not
// keep information nothing brings (removedWithLastFlow, followsFlows)
export async function removeEntryWithoutFlow(user: User, resourceId: string, dataSection: DataSection, entryId: string, informationId: string) {
    const resource = await findResource(user, resourceId);
    if(!resource) return;
    const rule = getDataSectionRule(resource.type, dataSection);
    if(!rule.removedWithLastFlow && !rule.followsFlows) return;
    // The flow of a field can end at the object the field is in: the object stays
    const entry = getEntries(resource, dataSection).find((candidate) => candidate.entryId.toString() === entryId);
    if(!entry || entry.informationId.toString() !== informationId || await hasArrivingFlow(user, entry)) return;
    await removeEntry(user, resourceId, dataSection, entryId);
}

// A data section that follows the flows (what an external element receives) holds exactly what they bring
export async function syncDataSectionsWithFlows(user: User, resourceId: string) {
    const resource = await findResource(user, resourceId);
    if(!resource) return;
    for(const dataSection of getDataSectionNames(resource.type).filter((name) => getDataSectionRule(resource.type, name).followsFlows)) {
        for(const entry of getEntries(resource, dataSection)) {
            await removeEntryWithoutFlow(user, resourceId, dataSection, entry.entryId.toString(), entry.informationId.toString());
        }
    }
}

// What is added by hand: a new field or object, or an existing one. An existing one that comes from another resource
// (or from another data section of the same resource, e.g. from its input to its output) also gets the flow from there.
// entryId: the entry that gets the flow, to link information again that is already there
export type InformationToAdd =
    | { fieldName: string }
    | { objectName: string }
    | { informationFieldId: string, source?: FlowEndToCreate, connectionId?: string | null, entryId?: string }
    | { informationObjectId: string, source?: FlowEndToCreate, connectionId?: string | null, entryId?: string };

export async function addInformation(user: User, resourceId: string, dataSection: unknown, kind: Kind, information: InformationToAdd) {
    const resource = await getExistingResource(user, resourceId);
    const usedDataSection = checkDataSection(resource, dataSection, kind);
    if(getDataSectionRule(resource.type, usedDataSection).followsFlows) throw new Error("This follows from what is sent to it, it cannot be changed by hand");

    let informationId: string;
    if('fieldName' in information || 'objectName' in information) {
        const name = ('fieldName' in information ? information.fieldName : information.objectName)?.trim();
        if(!name) throw new Error(`A ${kind} needs a name`);
        informationId = kind === 'field'
            ? (await createInformationField(user as UserJwtPayload, name))._id.toString()
            : (await createInformationObject(user as UserJwtPayload, name))._id.toString();
    }
    else {
        informationId = 'informationFieldId' in information ? information.informationFieldId : information.informationObjectId;
        if(!informationId) throw new Error(`Choose the ${kind}`);
        if(information.source) {
            if(!DATA_SECTION_NAMES.includes(information.source.dataSection)) throw new Error("Choose the data section it comes from");
            await createFlow(user, {
                kind,
                informationId,
                source: information.source,
                target: { resourceId, dataSection: usedDataSection, entryId: information.entryId },
                connectionId: information.connectionId ?? null
            });
            return withInformation(user, await findResource(user, resourceId));
        }
    }

    await addToDataSection(user, resourceId, usedDataSection, kind, informationId);
    return withInformation(user, await findResource(user, resourceId));
}

export async function removeInformation(user: User, resourceId: string, dataSection: unknown, entryId: string) {
    const resource = await getExistingResource(user, resourceId);
    const usedDataSection = checkDataSection(resource, dataSection, 'field');
    if(!getEntries(resource, usedDataSection).some((entry) => entry.entryId.toString() === entryId)) throw new Error("This information is no longer there");
    if(getDataSectionRule(resource.type, usedDataSection).followsFlows) throw new Error("This follows from what is sent to it, it cannot be changed by hand");

    await removeEntry(user, resourceId, usedDataSection, entryId);
    return withInformation(user, await findResource(user, resourceId));
}

// <-- A field moves between the data section and an object in it -->

// The flows of the field that start or end at one of these entries now do so at another entry
async function moveFlows(user: User, informationFieldId: string, fromEntries: IEntry[], toEntryId: Types.ObjectId) {
    const entryIds = fromEntries.map((entry) => entry.entryId);
    for(const end of ['source.entryId', 'target.entryId']) {
        await InformationFlow.updateMany(
            { environmentId: user.environmentId, kind: 'field', informationId: informationFieldId, [end]: { $in: entryIds } },
            { $set: { [end]: toEntryId } }
        );
    }
}

// The field now goes in an object in the data section: it leaves the data section itself. Its flows go to the entry of
// the object, since the field still lives on in there
export async function takeFieldOutOfDataSection(user: User, resourceId: string, dataSection: DataSection, informationFieldId: string, informationObjectId: string) {
    const resource = await getExistingResource(user, resourceId);
    checkDataSection(resource, dataSection, 'field');
    const entries = getEntries(resource, dataSection);
    const fieldEntries = entries.filter((entry) => isEntryOf(entry, 'field', informationFieldId));
    const objectEntry = entries.find((entry) => isEntryOf(entry, 'object', informationObjectId));
    if(objectEntry) {
        await moveFlows(user, informationFieldId, fieldEntries, objectEntry.entryId);
        await pullEntries(user, resourceId, dataSection, fieldEntries.map((entry) => entry.entryId));
    }
    // The object is somewhere else: the field is no longer in this data section
    else for(const entry of fieldEntries) await removeEntry(user, resourceId, dataSection, entry.entryId.toString());
    return findResource(user, resourceId);
}

// The field was taken out of an object: it goes back in the data section itself, with its flows
export async function putFieldBackInDataSection(user: User, resourceId: string, dataSection: DataSection, informationFieldId: string, informationObjectId: string) {
    const resource = await getExistingResource(user, resourceId);
    checkDataSection(resource, dataSection, 'field');
    await addToDataSection(user, resourceId, dataSection, 'field', informationFieldId);

    const updated = await getExistingResource(user, resourceId);
    const entries = getEntries(updated, dataSection);
    const fieldEntry = entries.find((entry) => isEntryOf(entry, 'field', informationFieldId));
    const objectEntries = entries.filter((entry) => isEntryOf(entry, 'object', informationObjectId));
    if(fieldEntry) await moveFlows(user, informationFieldId, objectEntries, fieldEntry.entryId);
    return updated;
}
