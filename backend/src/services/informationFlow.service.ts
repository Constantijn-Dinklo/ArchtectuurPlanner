import { UserJwtPayload } from "../middelware";
import InformationFlow from "../models/information/informationFlow.model";
import { canFlow, describeType, isHolder, isOnlyFields, receivesFromParent, DataSection, FlowPath } from "../types/resource.type";
import { findHoldingEntry, findResource, getArrivalEntry, getEntries, isEntryOf, removeEntryWithoutFlow } from "./resource.service";
import { getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getConnectionAllows, getHolderIds } from "./connection.service";
import { Connection } from "../types/connection.type";
import { Kind } from "../types/information.type";

// Every flow is one piece of information moving from an entry in one data section to an entry in another: { resourceId,
// dataSection, entryId } on each end. The entry is of the information itself, or of an object the field is in. Between two resources it goes through a connection whose ends hold the ends of the flow: the same resource, or
// the database of a table or file location of a file. Inside one resource (from its input to its output) there is no
// connection: the same resource is on both ends, with two different data sections. Neither is there from a parent into
// a child that is part of it (from an application into its endpoint): being inside it connects them.
//
// A flow follows the data sections (DATA_ROLES in types/resource.type.ts): it goes out of a data section of the source
// that sends and that holds the information, into a data section of the target that receives. Inside one resource only
// into a data section whose role receives from the role of the other (an output from the input).
//
// Only resources that hold information (holders) are the ends of flows. A flow gives the target the information: it
// arrives at an entry in the data section the flow goes into (getArrivalEntry). When the last flow that brings it is
// removed by hand, an input goes as well; what a table or file contains stays.

type User = Pick<UserJwtPayload, 'environmentId'>;

// One end of a flow to make: always a chosen data section of a resource. Without a chosen entry it leaves from the first
// entry that has the information, and arrives at one that nothing brings yet, or a new one
export interface FlowEndToCreate {
    resourceId: string;
    dataSection: DataSection;
    entryId?: string | null;
}

export interface FlowToCreate {
    kind: Kind;
    informationId: string;
    source: FlowEndToCreate;
    target: FlowEndToCreate;
    connectionId?: string | null;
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
// have the information in its data section. Returns the path the flow takes, the entry it leaves from and the target
async function checkFlowEnds(user: User, flow: FlowToCreate) {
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
    const sourceEntry = await findHoldingEntry(user, source, flow.source.dataSection, flow.kind, flow.informationId, flow.source.entryId);
    if(!sourceEntry) {
        throw new Error(`${source.name} does not have this ${flow.kind} in its ${flow.source.dataSection}, so it cannot send it`);
    }
    if(flow.kind === 'object' && isOnlyFields(target.type, flow.target.dataSection)) {
        throw new Error(`${describeType(target.type, true)} only holds fields: send the fields of the object instead`);
    }
    if(flow.target.entryId && !getEntries(target, flow.target.dataSection).some((entry) =>
        entry.entryId.toString() === flow.target.entryId && isEntryOf(entry, flow.kind, flow.informationId)
    )) {
        throw new Error(`${target.name} no longer has this ${flow.kind} in its ${flow.target.dataSection}`);
    }
    return { path, sourceEntryId: sourceEntry.entryId.toString(), target };
}

// Creates the flow, unless the same one already exists, and puts the information in the target. Every flow is made here
export async function createFlow(user: User, flow: FlowToCreate) {
    const { path, sourceEntryId, target } = await checkFlowEnds(user, flow);
    const connectionId = path === 'connection' ? flow.connectionId ?? null : null;
    if(path === 'connection' && !connectionId) throw new Error("A flow goes through one connection");
    if(connectionId) await checkFlowConnection(user, { kind: flow.kind, informationId: flow.informationId, sourceId: flow.source.resourceId, targetId: flow.target.resourceId }, connectionId);

    const existing = await InformationFlow.findOne({
        environmentId: user.environmentId,
        kind: flow.kind,
        informationId: flow.informationId,
        'source.entryId': sourceEntryId,
        'target.resourceId': flow.target.resourceId,
        'target.dataSection': flow.target.dataSection,
        connectionId
    });
    if(existing) {
        // The same information from the same place can only arrive once this way: not at a second entry as well
        if(flow.target.entryId && existing.target.entryId.toString() !== flow.target.entryId) {
            throw new Error(`This ${flow.kind} already goes from there to the ${flow.target.dataSection} of ${target.name}`);
        }
        return existing;
    }

    const targetEntryId = flow.target.entryId ?? await getArrivalEntry(user, target, flow.target.dataSection, flow.kind, flow.informationId);
    return InformationFlow.create({
        environmentId: user.environmentId,
        kind: flow.kind,
        informationId: flow.informationId,
        source: { resourceId: flow.source.resourceId, dataSection: flow.source.dataSection, entryId: sourceEntryId },
        target: { resourceId: flow.target.resourceId, dataSection: flow.target.dataSection, entryId: targetEntryId },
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

    return createFlow(user, { ...flow, connectionId });
}

// Moves the flow to another connection between the same two
export async function setFlowConnection(user: User, flowId: string, connectionId: string) {
    const flow = await InformationFlow.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return undefined;

    await checkFlowConnection(user, { kind: flow.kind, informationId: flow.informationId.toString(), sourceId: flow.source.resourceId.toString(), targetId: flow.target.resourceId.toString() }, connectionId);
    flow.connectionId = connectionId as any;
    await flow.save();
    return flow;
}

export async function removeInformationFlow(user: User, flowId: string) {
    const flow = await InformationFlow.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return { status: 404, message: "Flow not found" };
    await flow.deleteOne();

    const { resourceId, dataSection, entryId } = flow.target;
    await removeEntryWithoutFlow(user, resourceId.toString(), dataSection, entryId.toString(), flow.informationId.toString());
    return { status: 200, message: "Flow removed" };
}

// Removes the flows through the connection for information it no longer lets through (what its api stopped carrying)
export async function removeFlowsNotAllowed(user: User, connection: Connection) {
    const allows = await getConnectionAllows(user, connection);
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId: connection.id });
    for(const flow of flows) {
        if(!allows(flow.kind, flow.informationId.toString())) await removeInformationFlow(user, flow._id.toString());
    }
}

// A connection goes with everything that goes through it
export async function deleteConnectionWithFlows(user: UserJwtPayload, connectionId: string) {
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId });
    for(const flow of flows) await removeInformationFlow(user, flow._id.toString());
    return deleteConnection(user, connectionId);
}
