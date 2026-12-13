import { UserJwtPayload } from "../middelware";
import FieldFlow from "../models/information/fieldFlow.model";
import ObjectFlow from "../models/information/objectFlow.model";
import { canFlow, getDataSectionRule, isHolder, receivesFromParent, DataSection, FlowPath } from "../types/resource.type";
import { addToDataSection, findResource, getResourceType, holdsInformation, removeFromDataSection, syncDataSectionsWithFlows } from "./resource.service";
import { getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getConnectionAllows, getHolderIds } from "./connection.service";
import { Connection } from "../types/connection.type";

// Every flow is one piece of information moving from one data section to another: { resourceId, dataSection } on each
// end. Between two resources it goes through a connection whose ends hold the ends of the flow: the same resource, or
// the database of a table or file location of a file. Inside one resource (from its input to its output) there is no
// connection: the same resource is on both ends, with two different data sections. Neither is there from a parent into
// a child that is part of it (from an application into its endpoint): being inside it connects them.
//
// A flow follows the data sections (DATA_ROLES in types/resource.type.ts): it goes out of a data section of the source
// that sends and that holds the information, into a data section of the target that receives. Inside one resource only
// into a data section whose role receives from the role of the other (an output from the input).
//
// Only resources that hold information (holders) are the ends of flows. Flows added by hand, from what a resource
// receives from or sends to another resource, also give the target the information, in the data section the flow goes
// into. When the last flow that brings it is removed by hand, an input goes as well; what a table or file contains stays.

type Kind = 'field' | 'object';
type User = Pick<UserJwtPayload, 'environmentId'>;

// One end of a flow to make: always a chosen data section of a resource
export interface FlowEndToCreate {
    resourceId: string;
    dataSection: DataSection;
}

export interface FlowToCreate {
    kind: Kind;
    informationId: string;
    source: FlowEndToCreate;
    target: FlowEndToCreate;
    connectionId?: string | null;
}

function getModel(kind: Kind) {
    return (kind === 'field' ? FieldFlow : ObjectFlow) as typeof FieldFlow;
}

function getIdKey(kind: Kind) {
    return kind === 'field' ? 'informationFieldId' : 'informationObjectId';
}

// The connection has to exist, its ends have to hold the ends of the flow, and it has to let the information through
// (getConnectionAllows: through an api only what the api carries)
export async function checkFlowConnection(user: User, flow: { kind: Kind, informationId: string, sourceId: string, targetId: string }, connectionId: string) {
    const connection = await getConnection(user, connectionId);
    if(!connection) throw new Error("The connection of the flow does not exist");
    if(!getConnectionKindRule(connection.kind).carriesInformation) throw new Error("Choose how the information goes first");
    if(!(await getHolderIds(user, flow.sourceId)).includes(connection.source.id) || !(await getHolderIds(user, flow.targetId)).includes(connection.target.id)) {
        throw new Error("The connection does not go from the source to the target of the flow");
    }
    if(!(await getConnectionAllows(user, connection))(flow.kind, flow.informationId)) {
        throw new Error(`This ${flow.kind} cannot go through this connection: add it to what the connection carries first`);
    }
}

// The flow goes between the two data sections it names. They have to allow it (the role table), and the source has to
// have the information in its data section. Returns the path the flow takes
async function checkFlowEnds(user: User, flow: FlowToCreate): Promise<FlowPath> {
    const isInside = flow.source.resourceId === flow.target.resourceId;
    const source = await findResource(user, flow.source.resourceId);
    const target = isInside ? source : await findResource(user, flow.target.resourceId);
    if(!source || !isHolder(source.type)) throw new Error("Unknown source");
    if(!target || !isHolder(target.type)) throw new Error("Unknown target");

    const isFromParent = !isInside && target.parentId?.toString() === source.id
        && receivesFromParent(source.type, flow.source.dataSection, target.type, flow.target.dataSection);
    const path: FlowPath = isInside ? 'inside' : isFromParent ? 'fromParent' : 'connection';
    if(!canFlow(source.type, flow.source.dataSection, target.type, flow.target.dataSection, path)) {
        throw new Error(`Information cannot go from the ${flow.source.dataSection} of ${source.name} to the ${flow.target.dataSection} of ${target.name}`);
    }
    if(!(await holdsInformation(user, source, [flow.source.dataSection], flow.kind, flow.informationId))) {
        throw new Error(`${source.name} does not have this ${flow.kind} in its ${flow.source.dataSection}, so it cannot send it`);
    }
    return path;
}

// Creates the flow, unless the same one already exists. Every flow is made here
export async function createFlow(user: User, flow: FlowToCreate) {
    const path = await checkFlowEnds(user, flow);
    const connectionId = path === 'connection' ? flow.connectionId ?? null : null;
    if(path === 'connection' && !connectionId) throw new Error("A flow goes through one connection");
    if(connectionId) await checkFlowConnection(user, { kind: flow.kind, informationId: flow.informationId, sourceId: flow.source.resourceId, targetId: flow.target.resourceId }, connectionId);

    const fields = {
        environmentId: user.environmentId,
        [getIdKey(flow.kind)]: flow.informationId,
        'source.resourceId': flow.source.resourceId,
        'source.dataSection': flow.source.dataSection,
        'target.resourceId': flow.target.resourceId,
        'target.dataSection': flow.target.dataSection,
        connectionId
    };
    const Model = getModel(flow.kind);
    const existing = await Model.findOne(fields);
    return existing ?? await Model.create({
        environmentId: user.environmentId,
        [getIdKey(flow.kind)]: flow.informationId,
        source: { resourceId: flow.source.resourceId, dataSection: flow.source.dataSection },
        target: { resourceId: flow.target.resourceId, dataSection: flow.target.dataSection },
        connectionId
    });
}

// Information one resource receives from another, added by hand. Without a chosen connection it goes through a
// connection between the two, made when there is none. With several, it can be moved to another one afterwards
export async function addInformationFlow(user: UserJwtPayload, flow: FlowToCreate) {
    if(flow.source.resourceId === flow.target.resourceId) throw new Error("A resource cannot receive from itself");

    let connectionId = flow.connectionId ?? null;
    if(!connectionId) {
        const connection = (await getCarryingConnections(user, flow.source.resourceId, flow.target.resourceId))
            .find((candidate) => getConnectionKindRule(candidate.kind).carriesInformation);
        connectionId = connection?.id ?? (await connectParts(user, flow.source.resourceId, flow.target.resourceId)).id;
    }

    const created = await createFlow(user, { ...flow, connectionId });
    await addToReceiver(user, flow.target.resourceId, flow.target.dataSection, flow.kind, flow.informationId);
    return created;
}

// Moves the flow to another connection between the same two
export async function setFlowConnection(user: User, kind: Kind, flowId: string, connectionId: string) {
    const Model = getModel(kind);
    const flow = await Model.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return undefined;

    const informationId = (kind === 'field' ? (flow as any).informationFieldId : (flow as any).informationObjectId).toString();
    await checkFlowConnection(user, { kind, informationId, sourceId: flow.source.resourceId.toString(), targetId: flow.target.resourceId.toString() }, connectionId);
    flow.connectionId = connectionId as any;
    await flow.save();
    return flow;
}

// The target holds what it receives, in the data section the flow goes into
export async function addToReceiver(user: User, resourceId: string, dataSection: DataSection, kind: Kind, informationId: string) {
    const type = await getResourceType(user, resourceId);
    if(!type) return;
    if(getDataSectionRule(type, dataSection).followsFlows) await syncDataSectionsWithFlows(user, resourceId);
    else await addToDataSection(user, resourceId, dataSection, kind, informationId);
}

export async function removeInformationFlow(user: User, kind: Kind, flowId: string) {
    const Model = getModel(kind);
    const flow = await Model.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return { status: 404, message: "Flow not found" };
    await flow.deleteOne();

    const targetId = flow.target.resourceId.toString();
    const dataSection = flow.target.dataSection;
    const informationId = (kind === 'field'
        ? (flow as any).informationFieldId
        : (flow as any).informationObjectId).toString();

    const type = await getResourceType(user, targetId);
    if(!type) return { status: 200, message: "Flow removed" };
    if(getDataSectionRule(type, dataSection).followsFlows) await syncDataSectionsWithFlows(user, targetId);
    if(getDataSectionRule(type, dataSection).removedWithLastFlow) {
        // Still brought there by another flow: it stays
        const stillReceived = await Model.exists({
            environmentId: user.environmentId,
            [getIdKey(kind)]: informationId,
            'target.resourceId': targetId,
            'target.dataSection': dataSection
        });
        if(!stillReceived) await removeFromDataSection(user, targetId, dataSection, kind, informationId);
    }

    return { status: 200, message: "Flow removed" };
}

// Removes the flows through the connection for information it no longer lets through (what its api stopped carrying)
export async function removeFlowsNotAllowed(user: User, connection: Connection) {
    const allows = await getConnectionAllows(user, connection);
    for(const kind of ['field', 'object'] as const) {
        const flows = await getModel(kind).find({ environmentId: user.environmentId, connectionId: connection.id });
        for(const flow of flows) {
            const informationId = (kind === 'field' ? (flow as any).informationFieldId : (flow as any).informationObjectId).toString();
            if(!allows(kind, informationId)) await removeInformationFlow(user, kind, flow._id.toString());
        }
    }
}

// A connection goes with everything that goes through it
export async function deleteConnectionWithFlows(user: UserJwtPayload, connectionId: string) {
    for(const kind of ['field', 'object'] as const) {
        const flows = await getModel(kind).find({ environmentId: user.environmentId, connectionId });
        for(const flow of flows) await removeInformationFlow(user, kind, flow._id.toString());
    }
    return deleteConnection(user, connectionId);
}
