import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import InformationFlow, { IInformationFlow } from "../models/information/informationFlow.model";
import { IEntry, IResource } from "../models/resource.model";
import { carryCopiedEntries, carryPath, removeCarriedEntries } from "./api.service";
import { canFlow, describeType, isHolder, isOnlyFields, receivesFromParent, DATA_SECTION_NAMES, DataSection, FlowPath } from "../types/resource.type";
import { findHoldingEntry, findResource, getArrivalEntry, getChildEntries, getEntries, getEntriesWithin, isEntryOf, pushEntry, removeEntry, removeEntryWithoutFlow, syncDataSectionsWithFlows, InformationPath } from "./resource.service";
import { getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getConnectionAllows, getHolderIds, updateConnection } from "./connection.service";
import { Connection } from "../types/connection.type";
import { Kind } from "../types/information.type";

// Every flow is one piece of information moving from an entry in one data section to an entry in another: { resourceId,
// dataSection, entryId } on each end. The entry is of the information itself, also when it is in an object.
// Between two resources it goes through a connection whose ends hold the ends of the flow: the same resource, or
// the database of a table or file location of a file. Inside one resource (from its input to its output) there is no
// connection: the same resource is on both ends, with two different data sections. Neither is there from a parent into
// a child that is part of it (from an application into its endpoint): being inside it connects them.
//
// A flow follows the data sections (DATA_ROLES in types/resource.type.ts): it goes out of a data section of the source
// that sends and that holds the information, into a data section of the target that receives. Inside one resource only
// into a data section whose role receives from the role of the other (an output from the input).
//
// An object is sent with everything in it that the connection lets through (an api can carry an object without
// everything in it): a flow for the object, and one for each field and object in it, that arrives in the object there. These are its content flows: they move and go with the flow of the object. A field or object that
// is sent on its own arrives loose, also when it is in an object here.
//
// Only resources that hold information (holders) are the ends of flows. A flow gives the target the information: it
// arrives at an entry in the data section the flow goes into (getArrivalEntry). When the last flow that brings it is
// removed by hand, an input goes as well; what a table or file contains stays. When a flow goes because its api no
// longer carries the information, the entry stays without a flow, so the gap shows where it was received.

type User = Pick<UserJwtPayload, 'environmentId'>;

// One end of a flow to make: always a chosen data section of a resource. Without a chosen entry it leaves from the first
// entry that has the information, and arrives at one that nothing brings yet, or a new one.
// parentEntryId: the object in the target it arrives in; without it, it arrives loose
export interface FlowEndToCreate {
    resourceId: string;
    dataSection: DataSection;
    entryId?: string | null;
    parentEntryId?: string | null;
}

export interface FlowToCreate {
    kind: Kind;
    informationId: string;
    source: FlowEndToCreate;
    target: FlowEndToCreate;
    connectionId?: string | null;
    // Entries in the object that stay behind, with what is in them
    leaveOut?: string[];
    // Chosen by hand to go through an api: when the api does not carry it yet, it is added to the api
    addToApi?: boolean;
}

// The connection has to exist, and its ends have to hold the ends of the flow
async function getConnectionBetween(user: User, flow: { sourceId: string, targetId: string }, connectionId: string) {
    const connection = await getConnection(user, connectionId);
    if(!connection) throw new Error("The connection of the flow does not exist");
    if(!(await getHolderIds(user, flow.sourceId)).includes(connection.source.id) || !(await getHolderIds(user, flow.targetId)).includes(connection.target.id)) {
        throw new Error("The connection does not go from the source to the target of the flow");
    }
    return connection;
}

// The connection goes between the ends of the flow (getConnectionBetween), and carries information
async function getFlowConnection(user: User, flow: { sourceId: string, targetId: string }, connectionId: string) {
    const connection = await getConnectionBetween(user, flow, connectionId);
    if(!getConnectionKindRule(connection.kind).carriesInformation) throw new Error("Choose how the information goes first");
    return connection;
}

// It has to let the information through (getConnectionAllows: through an api only what the api carries)
async function checkConnectionAllows(user: User, connection: Connection, path: InformationPath) {
    const allows = await getConnectionAllows(user, connection);
    if(!allows(path)) {
        throw new Error(`This ${path[path.length - 1]!.kind} cannot go through this connection: add it to what the connection carries first`);
    }
    return allows;
}

// The connection goes between the ends of the flow and lets the information through. Returns what it lets through.
// addToApi: through an api that does not carry it yet, it is added to the api first
async function checkFlowConnection(user: User, flow: { path: InformationPath, sourceId: string, targetId: string }, connectionId: string, { addToApi = false } = {}) {
    const connection = await getFlowConnection(user, flow, connectionId);
    if(addToApi && getConnectionKindRule(connection.kind).throughApiOfSource && 'apiId' in connection) await carryPath(user, connection.apiId, flow.path);
    return checkConnectionAllows(user, connection, flow.path);
}

// The objects that go along the same way around a flow from this entry to a place in the object targetParentId: from the
// object it is in here to the object it is in there, through the same connection, and the objects around those
async function getObjectsAlong(user: User, source: IResource, sourceParentId: string | null, target: IResource, targetParentId: string | null, connectionId: string | null): Promise<InformationPath> {
    if(!sourceParentId || !targetParentId) return [];
    const flow = await InformationFlow.findOne({ environmentId: user.environmentId, 'source.entryId': sourceParentId, 'target.entryId': targetParentId, connectionId });
    if(!flow) return [];
    const around = await getObjectsAlong(user, source, getParentEntryId(source, sourceParentId), target, getParentEntryId(target, targetParentId), connectionId);
    return [...around, { kind: 'object', informationId: flow.informationId.toString() }];
}

function getParentEntryId(resource: IResource, entryId: string) {
    const entry = DATA_SECTION_NAMES.flatMap((dataSection) => getEntries(resource, dataSection)).find((candidate) => candidate.entryId.toString() === entryId);
    return entry?.parentEntryId?.toString() ?? null;
}

// What a flow brings, in the objects it goes along with
export async function getFlowPath(user: User, flow: IInformationFlow): Promise<InformationPath> {
    const source = await findResource(user, flow.source.resourceId.toString());
    const target = await findResource(user, flow.target.resourceId.toString());
    const own = { kind: flow.kind, informationId: flow.informationId.toString() };
    if(!source || !target) return [own];
    return [...await getObjectsAlong(user,
        source, getParentEntryId(source, flow.source.entryId.toString()),
        target, getParentEntryId(target, flow.target.entryId.toString()),
        flow.connectionId?.toString() ?? null
    ), own];
}

// The two data sections a flow goes between have to allow it (the role table). Returns the path the flow takes, and its
// two resources
async function checkFlowRoute(user: User, flow: Pick<FlowToCreate, 'source' | 'target'>) {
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
    return { path, source, target };
}

// The flow goes between the two data sections it names. They have to allow it (checkFlowRoute), and the source has to
// have the information in its data section. Returns the path the flow takes, the entry it leaves from and the target
async function checkFlowEnds(user: User, flow: FlowToCreate) {
    const { path, source, target } = await checkFlowRoute(user, flow);
    const sourceEntry = findHoldingEntry(source, flow.source.dataSection, flow.kind, flow.informationId, flow.source.entryId);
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
    return { path, sourceEntryId: sourceEntry.entryId.toString(), source, target };
}

// Creates the flow, unless the same one already exists, and puts the information in the target. What is in an object goes
// along; sending an object again sends what did not go yet. Every flow is made here
export async function createFlow(user: User, flow: FlowToCreate) {
    const { path, sourceEntryId, source, target } = await checkFlowEnds(user, flow);
    const connectionId = path === 'connection' ? flow.connectionId ?? null : null;
    if(path === 'connection' && !connectionId) throw new Error("A flow goes through one connection");
    const { entryId, parentEntryId } = flow.target;

    const informationPath: InformationPath = [
        ...await getObjectsAlong(user, source, getParentEntryId(source, sourceEntryId), target, entryId ? getParentEntryId(target, entryId) : parentEntryId ?? null, connectionId),
        { kind: flow.kind, informationId: flow.informationId }
    ];

    const route: FlowRoute = {
        source: { resourceId: flow.source.resourceId, dataSection: flow.source.dataSection },
        target: { resourceId: flow.target.resourceId, dataSection: flow.target.dataSection },
        connectionId
    };
    const inParent = parentEntryId
        ? getChildEntries(getEntries(target, flow.target.dataSection), parentEntryId).map((entry) => entry.entryId.toString())
        : undefined;
    const flowsThere = await findFlowsFrom(user, sourceEntryId, route);
    const existing = flowsThere.find((candidate) => {
        const arrivedAt = candidate.target.entryId.toString();
        return entryId ? arrivedAt === entryId : !inParent || inParent.includes(arrivedAt);
    });
    // The same information from the same place can only be sent once this way: not to a second entry as well
    if(!existing && flowsThere.length) throw new Error(`This ${flow.kind} already goes from there to the ${flow.target.dataSection} of ${target.name}`);

    const allows = connectionId
        ? await checkFlowConnection(user, { path: informationPath, sourceId: flow.source.resourceId, targetId: flow.target.resourceId }, connectionId, { addToApi: flow.addToApi })
        : () => true;

    const sent = existing ?? await insertFlow(user, flow.kind, flow.informationId, route, sourceEntryId,
        entryId ?? await getArrivalEntry(user, flow.target.resourceId, flow.target.dataSection, flow.kind, flow.informationId, parentEntryId ?? null)
    );
    if(flow.kind === 'object') await sendContents(user, route, (path, entryId) => allows(path) && !flow.leaveOut?.includes(entryId), informationPath, sourceEntryId, sent.target.entryId.toString());
    return sent;
}

// The two data sections a flow goes between, and the connection it goes through
interface FlowRoute {
    source: { resourceId: string, dataSection: DataSection };
    target: { resourceId: string, dataSection: DataSection };
    connectionId: string | null;
}

function findFlowsFrom(user: User, sourceEntryId: string, { target, connectionId }: FlowRoute) {
    return InformationFlow.find({
        environmentId: user.environmentId,
        'source.entryId': sourceEntryId,
        'target.resourceId': target.resourceId,
        'target.dataSection': target.dataSection,
        connectionId
    });
}

function insertFlow(user: User, kind: Kind, informationId: string, route: FlowRoute, sourceEntryId: string, targetEntryId: string) {
    return InformationFlow.create({
        environmentId: user.environmentId,
        kind,
        informationId,
        source: { ...route.source, entryId: sourceEntryId },
        target: { ...route.target, entryId: targetEntryId },
        connectionId: route.connectionId
    });
}

// What is in the object here goes into the object there, also further down. What already arrives in it stays as it is,
// and what the connection does not let through stays here. path: the object, in the objects it goes along with
async function sendContents(user: User, route: FlowRoute, allows: (path: InformationPath, entryId: string) => boolean, path: InformationPath, sourceObjectEntryId: string, targetObjectEntryId: string) {
    const source = await findResource(user, route.source.resourceId);
    if(!source) return;
    for(const child of getChildEntries(getEntries(source, route.source.dataSection), sourceObjectEntryId)) {
        const childEntryId = child.entryId.toString();
        const informationId = child.informationId.toString();
        const childPath = [...path, { kind: child.kind, informationId }];
        if(!allows(childPath, childEntryId)) continue;
        const target = await findResource(user, route.target.resourceId);
        if(!target) return;
        const inObject = getChildEntries(getEntries(target, route.target.dataSection), targetObjectEntryId).map((entry) => entry.entryId.toString());
        const existing = (await findFlowsFrom(user, childEntryId, route)).find((flow) => inObject.includes(flow.target.entryId.toString()));
        const sent = existing ?? await insertFlow(user, child.kind, informationId, route, childEntryId,
            await getArrivalEntry(user, route.target.resourceId, route.target.dataSection, child.kind, informationId, targetObjectEntryId)
        );
        if(child.kind === 'object') await sendContents(user, route, allows, childPath, childEntryId, sent.target.entryId.toString());
    }
}

// The flows of what is in an object, that go along with the flow of the object: from inside it here to inside it there,
// through the same connection. The ones furthest down come last
async function getContentFlows(user: User, flow: IInformationFlow) {
    if(flow.kind !== 'object') return [];
    const getWithin = async ({ resourceId, dataSection, entryId }: IInformationFlow['source']) => {
        const resource = await findResource(user, resourceId.toString());
        return resource ? getEntriesWithin(getEntries(resource, dataSection), entryId.toString()).map((entry) => entry.entryId) : [];
    };
    const targetEntryIds = await getWithin(flow.target);
    const flows = await InformationFlow.find({
        environmentId: user.environmentId,
        connectionId: flow.connectionId,
        'source.entryId': { $in: await getWithin(flow.source) },
        'target.entryId': { $in: targetEntryIds }
    });
    const getPosition = (content: IInformationFlow) => targetEntryIds.findIndex((id) => id.equals(content.target.entryId));
    return flows.sort((a, b) => getPosition(a) - getPosition(b));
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

// The way "comes from" gives a connection of which the way is not chosen yet (undecided): one of the sender's apis, or
// unknown
export type ChosenWay = { kind: 'api', apiId: string } | { kind: 'unknown' };

export interface ComesFrom {
    target: { resourceId: string, dataSection: DataSection, entryId: string };
    source: { resourceId: string, dataSection: DataSection };
    connectionId?: string | null;
    // Only for a connection that carries nothing yet
    way?: ChosenWay | null;
}

// "Comes from" (copyComesFrom). Everything about the entry and the sender is checked first. Then, through a connection of
// which the way is not chosen yet, the chosen way fills it, the same way choosing an api in Receives from does; when the
// information then still cannot come from there, the connection goes back to not chosen. A way is refused for a
// connection that already has one, and where no connection is gone through
export async function addComesFrom(user: User, comesFrom: ComesFrom) {
    const checked = await checkComesFrom(user, comesFrom);
    const { way, source, target } = comesFrom;
    if(!way) return copyComesFrom(user, comesFrom, checked);
    const connectionId = checked.throughConnectionId;
    if(!connectionId) throw new Error("A way is only chosen for a connection");
    const connection = await getConnectionBetween(user, { sourceId: source.resourceId, targetId: target.resourceId }, connectionId);
    if(getConnectionKindRule(connection.kind).carriesInformation) throw new Error("The way of this connection is already chosen");

    await updateConnection(user, connectionId, way);
    try {
        return await copyComesFrom(user, comesFrom, checked);
    }
    catch(err) {
        // What went wrong is what people need to know, also when going back fails
        await updateConnection(user, connectionId, { kind: connection.kind }).catch(() => undefined);
        throw err;
    }
}

// The entry is still there and nothing brings it yet, the information may go from the sender's data section into it,
// and the sender does not have it yet. Returns the entry, the entries of its data section, and the connection it goes
// through (none inside one resource or from its parent)
async function checkComesFrom(user: User, { target, source, connectionId }: ComesFrom) {
    const targetResource = await findResource(user, target.resourceId);
    const targetEntries = targetResource ? getEntries(targetResource, target.dataSection) : [];
    const entry = targetEntries.find((candidate) => candidate.entryId.toString() === target.entryId);
    if(!entry) throw new Error("This information is no longer there");
    if(await InformationFlow.exists({ environmentId: user.environmentId, 'target.entryId': entry.entryId })) {
        throw new Error("Something already brings it here: it cannot come from somewhere else as well");
    }
    const informationId = entry.informationId.toString();

    const { path, source: sender } = await checkFlowRoute(user, { source, target });
    const throughConnectionId = path === 'connection' ? connectionId ?? null : null;
    if(path === 'connection' && !throughConnectionId) throw new Error("A flow goes through one connection");
    if(entry.kind === 'object' && isOnlyFields(sender.type, source.dataSection)) {
        throw new Error(`${describeType(sender.type, true)} only holds fields: it cannot send an object`);
    }
    if(findHoldingEntry(sender, source.dataSection, entry.kind, informationId)) {
        throw new Error(`${sender.name} already has this ${entry.kind} in its ${source.dataSection}: link it from there instead`);
    }
    return { entry, targetEntries, throughConnectionId };
}

// "Comes from": an entry that nothing brings yet (the target) gets its information from a data section that does not have
// it yet, and could send it there (the source): of another resource through the connection, of the same resource, or
// of its parent. The information is put there with the same id, an object with everything in it here, also what
// already arrives here another way. A flow goes from each new entry into the entry that is already here: what already
// arrives gets a second flow. It goes in the object there that already sends the object it is in here, otherwise
// loose. One step back: what nothing brings is now there. Sources are not touched
async function copyComesFrom(user: User, { target, source }: ComesFrom, { entry, targetEntries, throughConnectionId }: Awaited<ReturnType<typeof checkComesFrom>>) {
    const informationId = entry.informationId.toString();

    // The object here it is in, when that already comes from there through the same connection: the copy goes in the
    // object it comes from, so its flow goes with the flow of the object. Through another connection it goes loose
    const objectFlow = entry.parentEntryId ? await InformationFlow.findOne({
        environmentId: user.environmentId,
        'target.entryId': entry.parentEntryId,
        'source.resourceId': source.resourceId,
        'source.dataSection': source.dataSection,
        connectionId: throughConnectionId
    }) : null;
    const sendingObjectId = objectFlow?.source.entryId.toString() ?? null;

    // The entries to copy, the outermost first, and what each one brings in the objects it goes along with
    const toCopy = [entry, ...getEntriesWithin(targetEntries, target.entryId)];
    const own = { kind: entry.kind, informationId };
    const objectPath = objectFlow ? await getFlowPath(user, objectFlow) : [];
    const paths = new Map<string, InformationPath>([[target.entryId, [...objectPath, own]]]);
    for(const child of toCopy.slice(1)) {
        paths.set(child.entryId.toString(), [...paths.get(child.parentEntryId!.toString())!, { kind: child.kind, informationId: child.informationId.toString() }]);
    }
    const connection = throughConnectionId
        ? await getFlowConnection(user, { sourceId: source.resourceId, targetId: target.resourceId }, throughConnectionId)
        : undefined;
    // Through an api the people chose it: what is copied goes in the api as well, so it may go through
    const apiId = connection && getConnectionKindRule(connection.kind).throughApiOfSource && 'apiId' in connection ? connection.apiId : null;
    const checkCopiesMayGoThrough = async () => {
        if(!connection) return;
        for(const copiedPath of paths.values()) await checkConnectionAllows(user, connection, copiedPath);
    };
    // Before anything changes, unless what is copied is added to the api first
    if(!apiId) await checkCopiesMayGoThrough();

    const copies: IEntry[] = [];
    const copyIds = new Map<string, string>();
    let carriedIds: Types.ObjectId[] = [];
    try {
        for(const copiedEntry of toCopy) {
            const entryId = copiedEntry.entryId.toString();
            const parentCopyId = copiedEntry === entry ? sendingObjectId : copyIds.get(copiedEntry.parentEntryId!.toString())!;
            const copyId = await pushEntry(user, source.resourceId, source.dataSection, copiedEntry.kind, copiedEntry.informationId.toString(), parentCopyId);
            copyIds.set(entryId, copyId);
            copies.push({ entryId: new Types.ObjectId(copyId), kind: copiedEntry.kind, informationId: copiedEntry.informationId, parentEntryId: parentCopyId ? new Types.ObjectId(parentCopyId) : null });
        }
        if(apiId) {
            carriedIds = await carryCopiedEntries(user, apiId, objectPath, copies);
            await checkCopiesMayGoThrough();
        }
        const route: FlowRoute = {
            source: { resourceId: source.resourceId, dataSection: source.dataSection },
            target: { resourceId: target.resourceId, dataSection: target.dataSection },
            connectionId: throughConnectionId
        };
        const flows = [];
        for(const copiedEntry of toCopy) {
            const entryId = copiedEntry.entryId.toString();
            flows.push(await insertFlow(user, copiedEntry.kind, copiedEntry.informationId.toString(), route, copyIds.get(entryId)!, entryId));
        }
        return flows[0]!;
    }
    catch(err) {
        const copyId = copyIds.get(target.entryId);
        if(copyId) await removeEntry(user, source.resourceId, source.dataSection, copyId);
        if(carriedIds.length) await removeCarriedEntries(user, apiId!, carriedIds);
        throw err;
    }
}

// Moves the flow to another connection between the same two; an object with what is in it
export async function setFlowConnection(user: User, flowId: string, connectionId: string) {
    const flow = await InformationFlow.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return undefined;

    const path: InformationPath = [{ kind: flow.kind, informationId: flow.informationId.toString() }];
    const allows = await checkFlowConnection(user, { path, sourceId: flow.source.resourceId.toString(), targetId: flow.target.resourceId.toString() }, connectionId);
    const contentFlows = await getContentFlows(user, flow);
    // The objects around the one that moves do not go along
    const around = (await getFlowPath(user, flow)).length - 1;
    for(const content of contentFlows) {
        if(!allows((await getFlowPath(user, content)).slice(around))) throw new Error("Not everything in the object can go through this connection: add it to what the connection carries first");
    }
    await InformationFlow.updateMany({ _id: { $in: contentFlows.map((content) => content._id) } }, { $set: { connectionId } });
    flow.connectionId = connectionId as any;
    await flow.save();
    return flow;
}

// An object no longer goes there, with everything that went along in it. keepEntries: what it brought stays where it
// arrived, except in what holds exactly what the flows bring (what an external element receives)
export async function removeInformationFlow(user: User, flowId: string, { keepEntries = false } = {}) {
    const flow = await InformationFlow.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return { status: 404, message: "Flow not found" };
    const flows = [flow, ...await getContentFlows(user, flow)];
    await InformationFlow.deleteMany({ _id: { $in: flows.map((removed) => removed._id) } });

    if(keepEntries) {
        await syncDataSectionsWithFlows(user, flow.target.resourceId.toString());
        return { status: 200, message: "Flow removed" };
    }
    // What is in an object first: the object itself stays when something in it still arrives another way
    for(const { target: { resourceId, dataSection, entryId } } of flows.reverse()) {
        await removeEntryWithoutFlow(user, resourceId.toString(), dataSection, entryId.toString());
    }
    return { status: 200, message: "Flow removed" };
}

// Removes the flows through the connection for information it no longer lets through (what its api stopped carrying).
// What they brought stays where it arrived, without a flow
export async function removeFlowsNotAllowed(user: User, connection: Connection) {
    const allows = await getConnectionAllows(user, connection);
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId: connection.id });
    const notAllowed: string[] = [];
    for(const flow of flows) if(!allows(await getFlowPath(user, flow))) notAllowed.push(flow._id.toString());
    for(const flowId of notAllowed) {
        await removeInformationFlow(user, flowId, { keepEntries: true });
    }
}

// A connection goes with everything that goes through it
export async function deleteConnectionWithFlows(user: UserJwtPayload, connectionId: string) {
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId });
    for(const flow of flows) await removeInformationFlow(user, flow._id.toString());
    return deleteConnection(user, connectionId);
}
