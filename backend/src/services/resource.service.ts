import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import Resource, { EDITABLE_FIELDS, getEmptyDataSections, IResource, RESOURCE_MODELS } from "../models/resource.model";
import ViewNode from "../models/canvas/viewNode.model";
import Endpoint from "../models/endpoint.model";
import Api from "../models/api.model";
import InformationField from "../models/information/informationField.model";
import InformationObject from "../models/information/informationObject.models";
import FieldFlow from "../models/information/fieldFlow.model";
import ObjectFlow from "../models/information/objectFlow.model";
import {
    describeType,
    getChildRule,
    getParentTypes,
    getDataSectionNames,
    getDataSectionRule,
    getInternalFlows,
    hasDataSection,
    isOnlyFields,
    getSendingDataSections,
    isResourceType,
    RESOURCE_TYPES,
    ResourceType,
    DataSection,
    DATA_SECTION_NAMES
} from "../types/resource.type";
import { createInformationField } from "./resourceField.service";
import { createInformationObject } from "./resourceObject.service";
import { deletePartConnections, getPartConnections } from "./connection.service";
import { createFlow } from "./informationFlow.service";
import { cleanupResourceApis } from "./api.service";

// The only place that creates, changes and removes resources, and the information in their data sections. What a type of
// resource can do comes from the type table (types/resource.type.ts)

type User = Pick<UserJwtPayload, 'environmentId'>;
type Kind = 'field' | 'object';

// The view node types of the canvas: a resource inside another one (a script, a file, a table) is a component there
const OWN_VIEW_NODE_TYPES: ResourceType[] = ['application', 'database', 'fileLocation', 'server', 'external'];

function getIdsKey(kind: Kind) {
    return kind === 'field' ? 'fieldIds' : 'objectIds';
}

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

// The ids of the information in a data section of a resource
export function getDataSectionIds(resource: IResource, dataSection: DataSection, kind: Kind): string[] {
    return (resource.information?.[dataSection]?.[getIdsKey(kind)] ?? []).map((id) => id.toString());
}

// The ids of the information in all these data sections of a resource
export function getDataSectionsIds(resource: IResource, dataSections: readonly DataSection[], kind: Kind): string[] {
    return [...new Set(dataSections.flatMap((dataSection) => getDataSectionIds(resource, dataSection, kind)))];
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
// cannot be on their own (the scripts of an application, the tables of a database), and their connections, flows,
// endpoints and apis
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

// The resources were removed: so are their endpoints, apis, connections and flows. Information that had one of
// them as its source has no source anymore. What external elements receive follows the flows that are left
export async function removeResourceFlows(user: User, resourceIds: string[]) {
    if(!resourceIds.length) return;

    await Endpoint.deleteMany({ environmentId: user.environmentId, resourceId: { $in: resourceIds } });
    await Api.deleteMany({ environmentId: user.environmentId, applicationId: { $in: resourceIds } });
    await deletePartConnections(user, resourceIds);

    const touchingResources = {
        environmentId: user.environmentId,
        $or: [
            { sourceResourceId: { $in: resourceIds } },
            { targetResourceId: { $in: resourceIds } }
        ]
    };
    const targetIds = new Set<string>([
        ...(await FieldFlow.distinct('targetResourceId', touchingResources)),
        ...(await ObjectFlow.distinct('targetResourceId', touchingResources))
    ].map((id) => id.toString()));

    await FieldFlow.deleteMany(touchingResources);
    await ObjectFlow.deleteMany(touchingResources);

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

// Puts the information in the data section. A resource that only holds fields gets the fields of an object instead
export async function addToDataSection(user: User, resourceId: string, dataSection: DataSection, kind: Kind, informationId: string) {
    const resource = await findResource(user, resourceId);
    if(!resource || !hasDataSection(resource.type, dataSection)) return;

    const toField = kind === 'object' && isOnlyFields(resource.type, dataSection);
    const ids = toField
        ? ((await InformationObject.findOne({ _id: informationId, environmentId: user.environmentId }))?.informationFieldIds ?? []).map((id) => id.toString())
        : [informationId];
    if(!ids.length) return;

    await Resource.updateOne(
        { _id: resourceId, environmentId: user.environmentId },
        { $addToSet: { [`information.${dataSection}.${getIdsKey(toField ? 'field' : kind)}`]: { $each: ids } } }
    );
}

// The flows of the information in the data section: from another resource into it when it receives, out of it to another
// resource when it sends, or both. A flow inside the resource (input -> output) belongs to the data section it flows into:
// it goes when the information leaves the output, not when it leaves the input. Then the output keeps knowing where
// it should come from, and shows that it no longer gets there
function getDataSectionFlowFilter(user: User, resource: IResource, dataSection: DataSection, kind: Kind, informationId: string) {
    const rule = getDataSectionRule(resource.type, dataSection);
    const resourceId = resource._id.toString();
    const flowsInto = getInternalFlows(resource.type).some((internalFlow) => internalFlow.to === dataSection);
    const ends = [
        ...(rule.receives ? [{ targetResourceId: resourceId, sourceResourceId: { $ne: resourceId } }] : []),
        ...(rule.sends ? [{ sourceResourceId: resourceId, targetResourceId: { $ne: resourceId } }] : []),
        ...(flowsInto ? [{ sourceResourceId: resourceId, targetResourceId: resourceId }] : [])
    ];
    return {
        environmentId: user.environmentId,
        [kind === 'field' ? 'informationFieldId' : 'informationObjectId']: informationId,
        $or: ends
    };
}

// What a resource no longer holds in a data section, it no longer receives there or sends on from there. The connections stay
export async function removeFromDataSection(user: User, resourceId: string, dataSection: DataSection, kind: Kind, informationId: string) {
    await Resource.updateOne(
        { _id: resourceId, environmentId: user.environmentId },
        { $pull: { [`information.${dataSection}.${getIdsKey(kind)}`]: informationId } }
    );
    const resource = await findResource(user, resourceId);
    if(!resource) return;
    const Model = (kind === 'field' ? FieldFlow : ObjectFlow) as typeof FieldFlow;
    await Model.deleteMany(getDataSectionFlowFilter(user, resource, dataSection, kind, informationId));
    if(getDataSectionRule(resource.type, dataSection).sends) await cleanupResourceApis(user, resourceId);
}

// A data section that follows the flows (what an external element receives) holds exactly what they bring
export async function syncDataSectionsWithFlows(user: User, resourceId: string) {
    const resource = await findResource(user, resourceId);
    if(!resource) return;
    const dataSections = getDataSectionNames(resource.type).filter((dataSection) => getDataSectionRule(resource.type, dataSection).followsFlows);
    if(!dataSections.length) return;

    const into = { environmentId: user.environmentId, targetResourceId: resourceId };
    const fieldIds = await FieldFlow.distinct('informationFieldId', into);
    const objectIds = await ObjectFlow.distinct('informationObjectId', into);
    await Resource.updateOne(
        { _id: resourceId, environmentId: user.environmentId },
        { $set: Object.fromEntries(dataSections.map((dataSection) => [`information.${dataSection}`, { fieldIds, objectIds }])) }
    );
}

// What is added by hand: a new field or object, or an existing one. An existing one that comes from another resource
// (or from another data section of the same resource, e.g. from its input to its output) also gets the flow from there
export type InformationToAdd =
    | { fieldName: string }
    | { objectName: string }
    | { informationFieldId: string, sourceResourceId?: string, connectionId?: string | null }
    | { informationObjectId: string, sourceResourceId?: string, connectionId?: string | null };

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
        if(information.sourceResourceId) {
            await createFlow(user, {
                kind,
                informationId,
                sourceResourceId: information.sourceResourceId,
                targetResourceId: resourceId,
                targetDataSection: usedDataSection,
                connectionId: information.connectionId ?? null
            });
        }
    }

    await addToDataSection(user, resourceId, usedDataSection, kind, informationId);
    return withInformation(user, await findResource(user, resourceId));
}

export async function removeInformation(user: User, resourceId: string, dataSection: unknown, kind: Kind, informationId: string) {
    const resource = await getExistingResource(user, resourceId);
    const usedDataSection = checkDataSection(resource, dataSection, kind);
    if(getDataSectionRule(resource.type, usedDataSection).followsFlows) throw new Error("This follows from what is sent to it, it cannot be changed by hand");

    await removeFromDataSection(user, resourceId, usedDataSection, kind, informationId);
    return withInformation(user, await findResource(user, resourceId));
}

// <-- A field moves between the data section and an object in it -->

// The field now goes in an object in the data section: it leaves the data section itself. Its flows stay, since the field still
// lives on in the object
export async function takeFieldOutOfDataSection(user: User, resourceId: string, dataSection: DataSection, informationFieldId: string) {
    const resource = await getExistingResource(user, resourceId);
    checkDataSection(resource, dataSection, 'field');
    await Resource.updateOne(
        { _id: resourceId, environmentId: user.environmentId },
        { $pull: { [`information.${dataSection}.fieldIds`]: informationFieldId } }
    );
    await cleanupResourceApis(user, resourceId);
    return findResource(user, resourceId);
}

// The field was taken out of an object: it goes back in the data section itself
export async function putFieldBackInDataSection(user: User, resourceId: string, dataSection: DataSection, informationFieldId: string) {
    const resource = await getExistingResource(user, resourceId);
    checkDataSection(resource, dataSection, 'field');
    await addToDataSection(user, resourceId, dataSection, 'field', informationFieldId);
    return findResource(user, resourceId);
}

// The resources that send this object on (it is in one of their sending data sections)
// Whether the resource has the information in one of these data sections. A field also counts when it is inside an object there
export async function holdsInformation(user: User, resource: IResource, dataSections: DataSection[], kind: Kind, informationId: string) {
    if(getDataSectionsIds(resource, dataSections, kind).includes(informationId)) return true;
    if(kind === 'object') return false;
    const objectIds = getDataSectionsIds(resource, dataSections, 'object');
    if(!objectIds.length) return false;
    return !!(await InformationObject.exists({ environmentId: user.environmentId, _id: { $in: objectIds }, informationFieldIds: informationId }));
}

export async function findSendersOf(user: User, kind: Kind, informationId: string) {
    const resources = await findResources(user);
    return resources.filter((resource) => getDataSectionsIds(resource, getSendingDataSections(resource.type), kind).includes(informationId));
}
