import { UserJwtPayload } from "../middelware";
import FieldFlow from "../models/information/fieldFlow.model";
import ObjectFlow from "../models/information/objectFlow.model";
import { describeType, getReceivingDataSection, getFlowRoutes, getDataSectionRule, isHolder, DataSection } from "../types/resource.type";
import { addToDataSection, findResource, getResourceType, holdsInformation, removeFromDataSection, syncDataSectionsWithFlows } from "./resource.service";
import { getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getHolderIds } from "./connection.service";

// Every flow is one piece of information moving from a source to a target, through a connection whose ends hold
// the ends of the flow: the same resource, or the database of a table or file location of a file. The one
// exception: inside one resource whose type has internal flows (from its input to its output) there is no connection.
//
// A flow follows the data sections (DATA_ROLES in types/resource.type.ts): it goes out of a data section of the source that sends and
// that holds the information, into a data section of the target that receives. Inside one resource it goes along one of the
// internal flows of its type instead.
//
// Only resources that hold information (holders) are the ends of flows. Flows added by hand, from what a
// resource receives from or sends to another resource, also give the receiver what it receives, in the data section of its
// type that receives (types/resource.type.ts). When the last flow that brings it is removed, an input goes as
// well; what a table or file contains stays.

type Kind = 'field' | 'object';
type User = Pick<UserJwtPayload, 'environmentId'>;

export interface FlowToCreate {
    kind: Kind;
    informationId: string;
    sourceResourceId: string;
    targetResourceId: string;
    // The data section of the target it goes into, when the caller chose one; otherwise any data section of the target that fits
    targetDataSection?: DataSection;
    connectionId?: string | null;
}

function getModel(kind: Kind) {
    return (kind === 'field' ? FieldFlow : ObjectFlow) as typeof FieldFlow;
}

function getIdKey(kind: Kind) {
    return kind === 'field' ? 'informationFieldId' : 'informationObjectId';
}

// The connection has to exist and its ends have to hold the ends of the flow
export async function checkFlowConnection(user: User, sourceId: string, targetId: string, connectionId: string) {
    const connection = await getConnection(user, connectionId);
    if(!connection) throw new Error("The connection of the flow does not exist");
    if(!getConnectionKindRule(connection.kind).carriesInformation) throw new Error("Choose how the information goes first");
    if(!(await getHolderIds(user, sourceId)).includes(connection.source.id) || !(await getHolderIds(user, targetId)).includes(connection.target.id)) {
        throw new Error("The connection does not go from the source to the target of the flow");
    }
}

// The flow has to follow one of the routes the data sections allow, and the source has to have the information where the
// route starts
async function checkFlowDataSections(user: User, flow: FlowToCreate, isInside: boolean) {
    const source = await findResource(user, flow.sourceResourceId);
    const target = isInside ? source : await findResource(user, flow.targetResourceId);
    if(!source || !isHolder(source.type)) throw new Error("Unknown source");
    if(!target || !isHolder(target.type)) throw new Error("Unknown target");

    const routes = getFlowRoutes(source.type, target.type, isInside)
        .filter((route) => !flow.targetDataSection || route.to === flow.targetDataSection);
    if(!routes.length) {
        if(isInside) throw new Error("Information cannot go from this resource to itself");
        throw new Error(flow.targetDataSection
            ? `The ${flow.targetDataSection} of ${describeType(target.type)} cannot receive information from another resource`
            : `${describeType(source.type, true)} cannot send information to ${describeType(target.type)}`);
    }

    const fromDataSections = [...new Set(routes.map((route) => route.from))];
    if(!(await holdsInformation(user, source, fromDataSections, flow.kind, flow.informationId))) {
        throw new Error(`${source.name} does not have this ${flow.kind} in its ${fromDataSections.join(' or ')}, so it cannot send it`);
    }
    return { sourceType: source.type, targetType: target.type };
}

// Creates the flow, unless the same one already exists. Every flow is made here
export async function createFlow(user: User, flow: FlowToCreate) {
    const isInside = flow.sourceResourceId === flow.targetResourceId;
    const { sourceType, targetType } = await checkFlowDataSections(user, flow, isInside);
    const connectionId = isInside ? null : flow.connectionId ?? null;
    if(!isInside && !connectionId) throw new Error("A flow goes through one connection");
    if(connectionId) await checkFlowConnection(user, flow.sourceResourceId, flow.targetResourceId, connectionId);

    const fields = {
        environmentId: user.environmentId,
        [getIdKey(flow.kind)]: flow.informationId,
        sourceResourceId: flow.sourceResourceId,
        sourceResourceType: sourceType,
        targetResourceId: flow.targetResourceId,
        targetResourceType: targetType,
        connectionId
    };
    const Model = getModel(flow.kind);
    return { flow: await Model.findOne(fields) ?? await Model.create(fields), targetType };
}

// Information one resource receives from another, added by hand. Without a chosen connection it goes through a
// connection between the two, made when there is none. With several, it can be moved to another one afterwards
export async function addInformationFlow(user: UserJwtPayload, flow: FlowToCreate) {
    if(flow.sourceResourceId === flow.targetResourceId) throw new Error("A resource cannot receive from itself");

    let connectionId = flow.connectionId ?? null;
    if(!connectionId) {
        const connection = (await getCarryingConnections(user, flow.sourceResourceId, flow.targetResourceId))
            .find((candidate) => getConnectionKindRule(candidate.kind).carriesInformation);
        connectionId = connection?.id ?? (await connectParts(user, flow.sourceResourceId, flow.targetResourceId)).id;
    }

    const created = await createFlow(user, { ...flow, connectionId });
    await addToReceiver(user, flow.targetResourceId, flow.kind, flow.informationId);
    return created.flow;
}

// Moves the flow to another connection between the same two
export async function setFlowConnection(user: User, kind: Kind, flowId: string, connectionId: string) {
    const Model = getModel(kind);
    const flow = await Model.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return undefined;

    await checkFlowConnection(user, flow.sourceResourceId.toString(), flow.targetResourceId.toString(), connectionId);
    flow.connectionId = connectionId as any;
    await flow.save();
    return flow;
}

// The receiver holds what it receives, in the data section of its type that receives
export async function addToReceiver(user: User, resourceId: string, kind: Kind, informationId: string) {
    const type = await getResourceType(user, resourceId);
    const dataSection = type && getReceivingDataSection(type);
    if(!dataSection) return;
    if(getDataSectionRule(type, dataSection).followsFlows) await syncDataSectionsWithFlows(user, resourceId);
    else await addToDataSection(user, resourceId, dataSection, kind, informationId);
}

export async function removeInformationFlow(user: UserJwtPayload, kind: Kind, flowId: string) {
    const Model = getModel(kind);
    const flow = await Model.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return { status: 404, message: "Flow not found" };
    await flow.deleteOne();

    const targetId = flow.targetResourceId.toString();
    const informationId = (kind === 'field'
        ? (flow as any).informationFieldId
        : (flow as any).informationObjectId).toString();

    const type = await getResourceType(user, targetId);
    const dataSection = type && getReceivingDataSection(type);
    if(dataSection && getDataSectionRule(type, dataSection).followsFlows) await syncDataSectionsWithFlows(user, targetId);
    if(dataSection && getDataSectionRule(type, dataSection).removedWithLastFlow) {
        // Still received from another resource: the input stays
        const stillReceived = await Model.exists({
            environmentId: user.environmentId,
            [getIdKey(kind)]: informationId,
            targetResourceId: targetId,
            sourceResourceId: { $ne: targetId }
        });
        if(!stillReceived) await removeFromDataSection(user, targetId, dataSection, kind, informationId);
    }

    return { status: 200, message: "Flow removed" };
}

// A connection goes with everything that goes through it
export async function deleteConnectionWithFlows(user: UserJwtPayload, connectionId: string) {
    for(const kind of ['field', 'object'] as const) {
        const flows = await getModel(kind).find({ environmentId: user.environmentId, connectionId });
        for(const flow of flows) await removeInformationFlow(user, kind, flow._id.toString());
    }
    return deleteConnection(user, connectionId);
}
