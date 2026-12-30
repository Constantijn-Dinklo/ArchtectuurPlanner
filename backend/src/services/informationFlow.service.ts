import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import InformationFlow, { IInformationFlow } from "../models/information/informationFlow.model";
import Resource, { IEntry, IResource } from "../models/resource.model";
import { carryCopiedEntries, carryPath } from "./api.service";
import { isInAnotherEnvironment } from "./environment.service";
import { canFlow, describeType, isHolder, isOnlyFields, receivesFromParent, DATA_SECTION_NAMES, DataSection, DataSectionRef, FlowPath } from "../types/resource.type";
import { findHoldingEntry, findResource, getArrivalEntry, getChildEntries, getEntries, getEntriesWithin, isEntryOf, pushEntry, InformationPath } from "./resource.service";
import { getInformationName } from "./resourceObject.service";
import { canHaveWays, getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getConnectionAllows, getConnectionsBetween, getHolderIds, isConnectionInAnotherEnvironment, updateConnection } from "./connection.service";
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
// arrives at an entry in the data section the flow goes into (getArrivalEntry). Removing a flow leaves the
// data sections alone, however it goes: the entry stays without a flow, so the gap shows where it was received.

type User = Pick<UserJwtPayload, 'environmentId'>;

// From one resource to another
export interface Direction {
    sourceId: string;
    targetId: string;
}

// One end of a flow to make: always a chosen data section of a resource. Without a chosen entry it leaves from the first
// entry that has the information, and arrives at one that nothing brings yet, or a new one.
// parentEntryId: the object in the target it arrives in; without it, it arrives loose
export interface FlowEndToCreate extends DataSectionRef {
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
        const { kind, informationId } = path[path.length - 1]!;
        throw new Error(`${await getInformationName(user, kind, informationId)} cannot go through this connection: add it to what the connection carries first`);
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

// The information a message is about: its name, so it is clear which of several picks is refused
async function describeInformation(user: User, { kind, informationId }: Pick<FlowToCreate, 'kind' | 'informationId'>) {
    return await getInformationName(user, kind, informationId) ?? `this ${kind}`;
}

// The flow goes between the two data sections it names. They have to allow it (checkFlowRoute), and the source has to
// have the information in its data section. A chosen entry or object in the target has to be there still. Returns the path the flow takes, the entry it leaves from and the target
async function checkFlowEnds(user: User, flow: FlowToCreate) {
    const { path, source, target } = await checkFlowRoute(user, flow);
    const sourceEntry = findHoldingEntry(source, flow.source.dataSection, flow.kind, flow.informationId, flow.source.entryId);
    if(!sourceEntry) {
        throw new Error(`${source.name} does not have ${await describeInformation(user, flow)} in its ${flow.source.dataSection}, so it cannot send it`);
    }
    if(flow.kind === 'object' && isOnlyFields(target.type, flow.target.dataSection)) {
        throw new Error(`${describeType(target.type, true)} only holds fields: send the fields of ${await describeInformation(user, flow)} instead`);
    }
    const targetEntries = getEntries(target, flow.target.dataSection);
    if(flow.target.entryId && !targetEntries.some((entry) =>
        entry.entryId.toString() === flow.target.entryId && isEntryOf(entry, flow.kind, flow.informationId)
    )) {
        throw new Error(`${target.name} no longer has ${await describeInformation(user, flow)} in its ${flow.target.dataSection}`);
    }
    if(flow.target.parentEntryId && !targetEntries.some((entry) => entry.entryId.toString() === flow.target.parentEntryId)) {
        throw new Error(`${await describeInformation(user, flow)} cannot go in the object it was picked for: that is no longer in the ${flow.target.dataSection} of ${target.name}`);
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
    if(!existing && flowsThere.length) throw new Error(`${await describeInformation(user, flow)} already goes from there to the ${flow.target.dataSection} of ${target.name}`);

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
    source: DataSectionRef;
    target: DataSectionRef;
    connectionId: string | null;
}

function findFlowsFrom(user: User, sourceEntryId: string, { target, connectionId }: Pick<FlowRoute, 'target' | 'connectionId'>) {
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
// through the same connection
async function getContentFlows(user: User, flow: IInformationFlow) {
    if(flow.kind !== 'object') return [];
    const getWithin = async ({ resourceId, dataSection, entryId }: IInformationFlow['source']) => {
        const resource = await findResource(user, resourceId.toString());
        return resource ? getEntriesWithin(getEntries(resource, dataSection), entryId.toString()).map((entry) => entry.entryId) : [];
    };
    return InformationFlow.find({
        environmentId: user.environmentId,
        connectionId: flow.connectionId,
        'source.entryId': { $in: await getWithin(flow.source) },
        'target.entryId': { $in: await getWithin(flow.target) }
    });
}

// The connection information goes through when none is chosen: the first between the two that carries information, made
// when there is none. Between a table or file and another resource that is the one of its database or file location
async function getConnectionToUse(user: User, { sourceId, targetId }: Direction) {
    const connection = (await getCarryingConnections(user, sourceId, targetId))
        .find((candidate) => getConnectionKindRule(candidate.kind).carriesInformation);
    return connection?.id ?? (await connectParts(user, sourceId, targetId)).id;
}

// One thing that was picked to go from one data section to another. The type says what is done with it:
// - send: an entry of the source goes to the target, an object without what is left out of it. parentEntryId: the object
//   in the target it arrives in; without it, it arrives loose
// - linkAgain: an entry of the target that nothing brings gets a flow from the source, that has the information already
// - comesFrom: an entry of the target that nothing brings comes from the source, that does not have it yet and gets it
// The last two are what the user saw: when the source changed since, the pick is refused, and never done as the other one
interface PickedEntry {
    kind: Kind;
    informationId: string;
    entryId: string;
}
export type PickToSend =
    | PickedEntry & { type: 'send', parentEntryId?: string | null, leaveOut?: string[] }
    | PickedEntry & { type: 'linkAgain' }
    | PickedEntry & { type: 'comesFrom' };

// Everything picked at once, between two data sections and through one connection. Without a chosen connection it goes
// through the one between the two (getConnectionToUse). With several, it can be moved to another one afterwards
export interface PicksToSend {
    source: DataSectionRef;
    target: DataSectionRef;
    connectionId?: string | null;
    picks: PickToSend[];
}

// Handles the picks in order, each with the result of the ones before. The first that is refused refuses all of them.
// Run it in a transaction (runInTransaction): nothing here takes back what the picks before it did
export async function sendPicks(user: User, { source: sourceInformationSection, target: targetInformationSection, connectionId, picks }: PicksToSend) {
    const direction = { sourceId: sourceInformationSection.resourceId, targetId: targetInformationSection.resourceId };
    if(direction.sourceId === direction.targetId) throw new Error("A resource cannot receive from itself");
    await checkPickedOnce(user, targetInformationSection, picks.filter((pick) => pick.type !== 'send'));
    const throughConnectionId = connectionId ?? await getConnectionToUse(user, direction);
    const route: FlowRoute = { source: sourceInformationSection, target: targetInformationSection, connectionId: throughConnectionId };
    const flows = [];
    for(const pick of picks) flows.push(await sendPick(user, pick, route));
    return flows;
}

async function sendPick(user: User, pick: PickToSend, route: FlowRoute) {
    if(pick.type === 'linkAgain') return linkAgain(user, pick, route);
    if(pick.type === 'comesFrom') {
        await checkIsHere(user, pick, route.target);
        return addComesFrom(user, { ...route, target: { ...route.target, entryId: pick.entryId } });
    }
    const { kind, informationId, entryId, parentEntryId, leaveOut } = pick;
    return createFlow(user, {
        kind,
        informationId,
        source: { ...route.source, entryId },
        target: { ...route.target, parentEntryId },
        connectionId: route.connectionId,
        leaveOut
    });
}

// What is picked among what is already here is picked once: not a second time in another entry, and not on its own as
// well as in an object that is picked. Two picked objects can have the same information in them
async function checkPickedOnce(user: User, targetInformationSection: DataSectionRef, picks: PickedEntry[]) {
    const targetResource = await findResource(user, targetInformationSection.resourceId);
    const entries = targetResource ? getEntries(targetResource, targetInformationSection.dataSection) : [];
    for(const pick of picks) {
        const isPickedAgain = picks.some((other) => other !== pick && (
            (other.kind === pick.kind && other.informationId === pick.informationId)
            || getEntriesWithin(entries, other.entryId).some((entry) => isEntryOf(entry, pick.kind, pick.informationId))
        ));
        if(isPickedAgain) throw new Error(`${await describeInformation(user, pick)} was picked twice among what is already here: pick it once`);
    }
}

// The picked entry is still in the data section
async function checkIsHere(user: User, { kind, informationId, entryId }: PickedEntry, targetInformationSection: DataSectionRef) {
    const { resourceId, dataSection } = targetInformationSection;
    const targetResource = await findResource(user, resourceId);
    if(!targetResource) throw new Error("Unknown target");
    if(!findHoldingEntry(targetResource, dataSection, kind, informationId, entryId)) {
        throw new Error(`${targetResource.name} no longer has ${await describeInformation(user, { kind, informationId })} in its ${dataSection}`);
    }
}

// A flow into the entry that is already here, from the first entry of the source that has the information and does not
// send it here this way yet. Nothing is added to the source; an api gets what it does not carry yet. When a pick before
// this one, or someone else, linked it from there already, that flow is used
async function linkAgain(user: User, pick: PickedEntry, route: FlowRoute) {
    const { source: sourceInformationSection, target: targetInformationSection, connectionId } = route;
    const { kind, informationId, entryId } = pick;
    await checkIsHere(user, pick, targetInformationSection);
    const { source: sourceResource, target: targetResource } = await checkFlowRoute(user, route);
    const name = await describeInformation(user, pick);

    const arriving = await InformationFlow.find({ environmentId: user.environmentId, 'target.entryId': entryId });
    const linked = arriving.find((flow) =>
        flow.source.resourceId.toString() === sourceInformationSection.resourceId
        && flow.source.dataSection === sourceInformationSection.dataSection
        && (flow.connectionId?.toString() ?? null) === connectionId
    );
    if(arriving.length && !linked) throw new Error(`Something already brings ${name} here: it cannot be linked again`);

    let sourceEntryId = linked?.source.entryId.toString();
    if(!sourceEntryId) {
        const holding = getEntries(sourceResource, sourceInformationSection.dataSection).filter((entry) => isEntryOf(entry, kind, informationId));
        if(!holding.length) throw new Error(`${sourceResource.name} no longer has ${name} in its ${sourceInformationSection.dataSection}, so it cannot be linked again`);
        for(const entry of holding) {
            if((await findFlowsFrom(user, entry.entryId.toString(), route)).length) continue;
            sourceEntryId = entry.entryId.toString();
            break;
        }
        if(!sourceEntryId) throw new Error(`${name} already goes from there to the ${targetInformationSection.dataSection} of ${targetResource.name}`);
    }
    return createFlow(user, {
        kind,
        informationId,
        source: { ...sourceInformationSection, entryId: sourceEntryId },
        target: { ...targetInformationSection, entryId },
        connectionId,
        addToApi: true
    });
}

// The way "comes from" gives a connection of which the way is not chosen yet (undecided): one of the sender's apis, or
// unknown
export type ChosenWay = { kind: 'api', apiId: string } | { kind: 'unknown' };

export interface ComesFrom {
    target: DataSectionRef & { entryId: string };
    source: DataSectionRef;
    connectionId?: string | null;
    // Only for a connection that carries nothing yet
    way?: ChosenWay | null;
}

// "Comes from" (copyComesFrom). Everything about the entry and the sender is checked first. Then, through a connection of
// which the way is not chosen yet, the chosen way fills it, the same way choosing an api in Receives from does. A way is
// refused for a connection that already has one, and where no connection is gone through.
// Run it in a transaction (runInTransaction): when it fails half way, nothing here takes back what was already changed
export async function addComesFrom(user: User, comesFrom: ComesFrom) {
    const checked = await checkComesFrom(user, comesFrom);
    const { way, source, target } = comesFrom;
    if(!way) return copyComesFrom(user, comesFrom, checked);
    const connectionId = checked.throughConnectionId;
    if(!connectionId) throw new Error("A way is only chosen for a connection");
    const connection = await getConnectionBetween(user, { sourceId: source.resourceId, targetId: target.resourceId }, connectionId);
    if(getConnectionKindRule(connection.kind).carriesInformation) throw new Error("The way of this connection is already chosen");

    await updateConnection(user, connectionId, way);
    return copyComesFrom(user, comesFrom, checked);
}

// The entry is still there and nothing brings it yet, the information may go from the sender's data section into it,
// and the sender does not have it yet. Returns the entry, the entries of its data section, and the connection it goes
// through (none inside one resource or from its parent)
async function checkComesFrom(user: User, { target, source, connectionId }: ComesFrom) {
    const targetResource = await findResource(user, target.resourceId);
    const targetEntries = targetResource ? getEntries(targetResource, target.dataSection) : [];
    const entry = targetEntries.find((candidate) => candidate.entryId.toString() === target.entryId);
    if(!entry) throw new Error("This information is no longer there");
    const informationId = entry.informationId.toString();
    const name = await describeInformation(user, { kind: entry.kind, informationId });
    if(await InformationFlow.exists({ environmentId: user.environmentId, 'target.entryId': entry.entryId })) {
        throw new Error(`Something already brings ${name} here: it cannot come from somewhere else as well`);
    }

    const { path, source: sender } = await checkFlowRoute(user, { source, target });
    const throughConnectionId = path === 'connection' ? connectionId ?? null : null;
    if(path === 'connection' && !throughConnectionId) throw new Error("A flow goes through one connection");
    if(entry.kind === 'object' && isOnlyFields(sender.type, source.dataSection)) {
        throw new Error(`${describeType(sender.type, true)} only holds fields: it cannot send ${name}`);
    }
    if(findHoldingEntry(sender, source.dataSection, entry.kind, informationId)) {
        throw new Error(`${sender.name} already has ${name} in its ${source.dataSection}: link it from there instead`);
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

    const copies: IEntry[] = [];
    const copyIds = new Map<string, string>();
    for(const copiedEntry of toCopy) {
        const entryId = copiedEntry.entryId.toString();
        const parentCopyId = copiedEntry === entry ? sendingObjectId : copyIds.get(copiedEntry.parentEntryId!.toString())!;
        const copyId = await pushEntry(user, source.resourceId, source.dataSection, copiedEntry.kind, copiedEntry.informationId.toString(), parentCopyId);
        copyIds.set(entryId, copyId);
        copies.push({ entryId: new Types.ObjectId(copyId), kind: copiedEntry.kind, informationId: copiedEntry.informationId, parentEntryId: parentCopyId ? new Types.ObjectId(parentCopyId) : null });
    }
    if(apiId) await carryCopiedEntries(user, apiId, objectPath, copies);
    if(connection) {
        for(const copiedPath of paths.values()) await checkConnectionAllows(user, connection, copiedPath);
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

// Moves the flow to another connection between the same two; an object with the flows of what is in it. What goes along
// in an object does not move on its own, so the two never come through different connections. Refused when the
// connection does not let everything through (nothing is added to its api), or when one of them already goes there
// through it.
// Run it in a transaction (runInTransaction): the flows are moved first, and checked where they are then
export async function moveFlowToConnection(user: User, flowId: string, connectionId: string) {
    const flow = await InformationFlow.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return undefined;
    if((await getFlowPath(user, flow)).length > 1) {
        throw new Error(`${await getInformationName(user, flow.kind, flow.informationId.toString())} goes along in an object: move the object instead`);
    }
    const connection = await getFlowConnection(user, { sourceId: flow.source.resourceId.toString(), targetId: flow.target.resourceId.toString() }, connectionId);

    const movedIds = [flow, ...await getContentFlows(user, flow)].map((moved) => moved._id);
    await InformationFlow.updateMany({ _id: { $in: movedIds }, environmentId: user.environmentId }, { $set: { connectionId } });

    const movedFlows = await InformationFlow.find({ _id: { $in: movedIds }, environmentId: user.environmentId });
    for(const moved of movedFlows) {
        await checkConnectionAllows(user, connection, await getFlowPath(user, moved));
        await checkNotThereYet(user, moved, movedFlows);
    }
    return movedFlows.find((moved) => moved.id === flow.id);
}

// The same entry does not go to the same data section through the connection of the moved flow already. What moved
// together does not count: an entry can arrive twice in one object
async function checkNotThereYet(user: User, flow: IInformationFlow, movedFlows: { _id: Types.ObjectId }[]) {
    const { dataSection } = flow.target;
    const resourceId = flow.target.resourceId.toString();
    const flowsThere = await findFlowsFrom(user, flow.source.entryId.toString(), { target: { resourceId, dataSection }, connectionId: flow.connectionId?.toString() ?? null });
    if(flowsThere.every((there) => movedFlows.some((moved) => moved._id.equals(there._id)))) return;
    const name = await getInformationName(user, flow.kind, flow.informationId.toString());
    const target = await findResource(user, resourceId);
    throw new Error(`${name} already goes from there to the ${dataSection} of ${target?.name} through this connection`);
}

// Only the flows go, for an object with the flows of everything that went along in it (worked out before any of them is
// removed). The entries at both ends stay: the one it arrived at shows that nothing brings it any more
async function removeWithContents(user: User, flows: (IInformationFlow & { _id: Types.ObjectId })[]) {
    const contentFlows = [];
    for(const flow of flows) contentFlows.push(...await getContentFlows(user, flow));
    await InformationFlow.deleteMany({ environmentId: user.environmentId, _id: { $in: [...flows, ...contentFlows].map((removed) => removed._id) } });
}

// Removes one or more flows (an item in the list can stand for several), each with what went along in it. What is already
// gone counts as removed
export async function removeInformationFlows(user: User, flowIds: string[]) {
    if(await isInAnotherEnvironment(user, InformationFlow, flowIds)) throw new Error("This flow is in another environment");
    await removeWithContents(user, await InformationFlow.find({ _id: { $in: flowIds }, environmentId: user.environmentId }));
}

// Refuses a direction inside one resource, or with a resource of another environment. One that is already gone is fine
async function checkDirection(user: User, { sourceId, targetId }: Direction) {
    if(sourceId === targetId) throw new Error("Choose two different resources");
    if(await isInAnotherEnvironment(user, Resource, [sourceId, targetId])) throw new Error("This resource is in another environment");
}

// Removes all flows from one resource to another, in this direction only (a table or file taken out of "Receives from" or
// "Sends to"). The connection stays, also without flows, and so do the entries at both ends. What is already gone, also
// one of the two resources, counts as removed
export async function removeFlowsBetween(user: User, direction: Direction) {
    await checkDirection(user, direction);
    await InformationFlow.deleteMany({ environmentId: user.environmentId, 'source.resourceId': direction.sourceId, 'target.resourceId': direction.targetId });
}

// Removes the flows through the connection for information it no longer lets through (what its api stopped carrying).
// What they brought stays where it arrived, without a flow
export async function removeFlowsNotAllowed(user: User, connection: Connection) {
    const allows = await getConnectionAllows(user, connection);
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId: connection.id });
    const notAllowed: typeof flows = [];
    for(const flow of flows) if(!allows(await getFlowPath(user, flow))) notAllowed.push(flow);
    await removeWithContents(user, notAllowed);
}

// A connection goes with the flows through it. What they brought stays where it arrived
export async function deleteConnectionWithFlows(user: User, connectionId: string) {
    await InformationFlow.deleteMany({ environmentId: user.environmentId, connectionId });
    return deleteConnection(user, connectionId);
}

// Removes one way from one resource to another, with the flows through it. When it was the last connection in this
// direction the two stay connected as undecided, so another way can be chosen. Only between resources that can
// have ways (canHaveWays). What is already gone counts as removed
export async function removeWay(user: User, connectionId: string) {
    if(await isConnectionInAnotherEnvironment(user, connectionId)) throw new Error("This connection is in another environment");
    const connection = await getConnection(user, connectionId);
    if(!connection) return;
    const { source, target } = connection;
    if(!canHaveWays(source.type, target.type)) throw new Error("This connection is not one of several ways: remove the connected resource instead");
    await deleteConnectionWithFlows(user, connectionId);
    await connectParts(user, source.id, target.id);
}

// Removes all connections from one resource to another, in this direction only, with the flows through them: for a
// database or file location those of its tables or files. What is already gone, also one of the two resources, counts
// as removed
export async function disconnectResources(user: User, direction: Direction) {
    await checkDirection(user, direction);
    for(const connection of await getConnectionsBetween(user, direction.sourceId, direction.targetId)) {
        await deleteConnectionWithFlows(user, connection.id);
    }
}
