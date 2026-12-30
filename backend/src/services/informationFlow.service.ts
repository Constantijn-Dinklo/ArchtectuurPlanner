import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import InformationFlow, { IInformationFlow } from "../models/information/informationFlow.model";
import Resource, { IEntry, IResource } from "../models/resource.model";
import { carryCopiedEntries, carryPath } from "./api.service";
import { isInAnotherEnvironment } from "./environment.service";
import { canFlow, describeType, isHolder, isOnlyFields, receivesFromParent, DATA_SECTION_NAMES, DataSection, DataSectionRef, FlowPath } from "../types/resource.type";
import { findHoldingEntry, findResource, getArrivalEntry, getChildEntries, getEntries, getEntriesWithin, isEntryOf, pushEntry, InformationPath } from "./resource.service";
import { getInformationName } from "./resourceObject.service";
import { canHaveSeveralConnections, getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getConnectionAllows, getConnectionsBetween, getHolderIds, isConnectionInAnotherEnvironment, updateConnection } from "./connection.service";
import { Connection } from "../types/connection.type";
import { Kind } from "../types/information.type";

type User = Pick<UserJwtPayload, 'environmentId'>;

export interface Direction {
    sourceResourceId: string;
    targetResourceId: string;
}

export interface FlowEndToCreate extends DataSectionRef {
    // Without it: the first entry that has the information, or in the target one that nothing brings yet or a new one
    entryId?: string | null;
    // The object in the target it arrives in; without it, it arrives loose
    parentEntryId?: string | null;
}

export interface FlowToCreate {
    kind: Kind;
    informationId: string;
    sourceInformationSection: FlowEndToCreate;
    targetInformationSection: FlowEndToCreate;
    connectionId?: string | null;
    // Entry ids in the object that stay behind, with what is in them
    leaveOut?: string[];
    // When the api does not carry it yet, it is added to the api instead of refused
    addToApi?: boolean;
}

// <-- Checking -->

async function getConnectionBetween(user: User, flow: { sourceResourceId: string, targetResourceId: string }, connectionId: string) {
    const connection = await getConnection(user, connectionId);
    if(!connection) throw new Error("The connection of the flow does not exist");
    if(!(await getHolderIds(user, flow.sourceResourceId)).includes(connection.sourceResource.id) || !(await getHolderIds(user, flow.targetResourceId)).includes(connection.targetResource.id)) {
        throw new Error("The connection does not go from the source to the target of the flow");
    }
    return connection;
}

async function getFlowConnection(user: User, flow: { sourceResourceId: string, targetResourceId: string }, connectionId: string) {
    const connection = await getConnectionBetween(user, flow, connectionId);
    if(!getConnectionKindRule(connection.kind).carriesInformation) throw new Error("Choose how the information goes first");
    return connection;
}

async function checkConnectionAllows(user: User, connection: Connection, path: InformationPath) {
    const allows = await getConnectionAllows(user, connection);
    if(!allows(path)) {
        const { kind, informationId } = path[path.length - 1]!;
        throw new Error(`${await getInformationName(user, kind, informationId)} cannot go through this connection: add it to what the connection carries first`);
    }
    return allows;
}

async function checkFlowConnection(user: User, flow: { path: InformationPath, sourceResourceId: string, targetResourceId: string }, connectionId: string, { addToApi = false } = {}) {
    const connection = await getFlowConnection(user, flow, connectionId);
    if(addToApi && getConnectionKindRule(connection.kind).throughApiOfSource && 'apiId' in connection) await carryPath(user, connection.apiId, flow.path);
    return checkConnectionAllows(user, connection, flow.path);
}

async function getObjectsAlong(user: User, sourceResource: IResource, sourceParentId: string | null, targetResource: IResource, targetParentId: string | null, connectionId: string | null): Promise<InformationPath> {
    if(!sourceParentId || !targetParentId) return [];
    const flow = await InformationFlow.findOne({ environmentId: user.environmentId, 'sourceInformationSection.entryId': sourceParentId, 'targetInformationSection.entryId': targetParentId, connectionId });
    if(!flow) return [];
    const around = await getObjectsAlong(user, sourceResource, getParentEntryId(sourceResource, sourceParentId), targetResource, getParentEntryId(targetResource, targetParentId), connectionId);
    return [...around, { kind: 'object', informationId: flow.informationId.toString() }];
}

function getParentEntryId(resource: IResource, entryId: string) {
    const entry = DATA_SECTION_NAMES.flatMap((dataSection) => getEntries(resource, dataSection)).find((candidate) => candidate.entryId.toString() === entryId);
    return entry?.parentEntryId?.toString() ?? null;
}

export async function getFlowPath(user: User, flow: IInformationFlow): Promise<InformationPath> {
    const sourceResource = await findResource(user, flow.sourceInformationSection.resourceId.toString());
    const targetResource = await findResource(user, flow.targetInformationSection.resourceId.toString());
    const own = { kind: flow.kind, informationId: flow.informationId.toString() };
    if(!sourceResource || !targetResource) return [own];
    return [...await getObjectsAlong(user,
        sourceResource, getParentEntryId(sourceResource, flow.sourceInformationSection.entryId.toString()),
        targetResource, getParentEntryId(targetResource, flow.targetInformationSection.entryId.toString()),
        flow.connectionId?.toString() ?? null
    ), own];
}

async function checkFlowRoute(user: User, flow: Pick<FlowToCreate, 'sourceInformationSection' | 'targetInformationSection'>) {
    const isInside = flow.sourceInformationSection.resourceId === flow.targetInformationSection.resourceId;
    const sourceResource = await findResource(user, flow.sourceInformationSection.resourceId);
    const targetResource = isInside ? sourceResource : await findResource(user, flow.targetInformationSection.resourceId);
    if(!sourceResource || !isHolder(sourceResource.type)) throw new Error("Unknown source");
    if(!targetResource || !isHolder(targetResource.type)) throw new Error("Unknown target");

    const isFromParent = !isInside && targetResource.parentId?.toString() === sourceResource.id
        && receivesFromParent(sourceResource.type, flow.sourceInformationSection.dataSection, targetResource.type, flow.targetInformationSection.dataSection);
    const path: FlowPath = isInside ? 'inside' : isFromParent ? 'fromParent' : 'connection';
    if(!canFlow(sourceResource.type, flow.sourceInformationSection.dataSection, targetResource.type, flow.targetInformationSection.dataSection, path)) {
        throw new Error(`Information cannot go from the ${flow.sourceInformationSection.dataSection} of ${sourceResource.name} to the ${flow.targetInformationSection.dataSection} of ${targetResource.name}`);
    }
    return { path, sourceResource, targetResource };
}

async function describeInformation(user: User, { kind, informationId }: Pick<FlowToCreate, 'kind' | 'informationId'>) {
    return await getInformationName(user, kind, informationId) ?? `this ${kind}`;
}

async function checkFlowEnds(user: User, flow: FlowToCreate) {
    const { path, sourceResource, targetResource } = await checkFlowRoute(user, flow);
    const sourceEntry = findHoldingEntry(sourceResource, flow.sourceInformationSection.dataSection, flow.kind, flow.informationId, flow.sourceInformationSection.entryId);
    if(!sourceEntry) {
        throw new Error(`${sourceResource.name} does not have ${await describeInformation(user, flow)} in its ${flow.sourceInformationSection.dataSection}, so it cannot send it`);
    }
    if(flow.kind === 'object' && isOnlyFields(targetResource.type, flow.targetInformationSection.dataSection)) {
        throw new Error(`${describeType(targetResource.type, true)} only holds fields: send the fields of ${await describeInformation(user, flow)} instead`);
    }
    const targetEntries = getEntries(targetResource, flow.targetInformationSection.dataSection);
    if(flow.targetInformationSection.entryId && !targetEntries.some((entry) =>
        entry.entryId.toString() === flow.targetInformationSection.entryId && isEntryOf(entry, flow.kind, flow.informationId)
    )) {
        throw new Error(`${targetResource.name} no longer has ${await describeInformation(user, flow)} in its ${flow.targetInformationSection.dataSection}`);
    }
    if(flow.targetInformationSection.parentEntryId && !targetEntries.some((entry) => entry.entryId.toString() === flow.targetInformationSection.parentEntryId)) {
        throw new Error(`${await describeInformation(user, flow)} cannot go in the object it was picked for: that is no longer in the ${flow.targetInformationSection.dataSection} of ${targetResource.name}`);
    }
    return { path, sourceEntryId: sourceEntry.entryId.toString(), sourceResource, targetResource };
}

// <-- Making flows -->

export async function createFlow(user: User, flow: FlowToCreate) {
    const { path, sourceEntryId, sourceResource, targetResource } = await checkFlowEnds(user, flow);
    const connectionId = path === 'connection' ? flow.connectionId ?? null : null;
    if(path === 'connection' && !connectionId) throw new Error("A flow goes through one connection");
    const { entryId, parentEntryId } = flow.targetInformationSection;

    const informationPath: InformationPath = [
        ...await getObjectsAlong(user, sourceResource, getParentEntryId(sourceResource, sourceEntryId), targetResource, entryId ? getParentEntryId(targetResource, entryId) : parentEntryId ?? null, connectionId),
        { kind: flow.kind, informationId: flow.informationId }
    ];

    const route: FlowRoute = {
        sourceInformationSection: { resourceId: flow.sourceInformationSection.resourceId, dataSection: flow.sourceInformationSection.dataSection },
        targetInformationSection: { resourceId: flow.targetInformationSection.resourceId, dataSection: flow.targetInformationSection.dataSection },
        connectionId
    };
    const inParent = parentEntryId
        ? getChildEntries(getEntries(targetResource, flow.targetInformationSection.dataSection), parentEntryId).map((entry) => entry.entryId.toString())
        : undefined;
    const flowsThere = await findFlowsFrom(user, sourceEntryId, route);
    const existing = flowsThere.find((candidate) => {
        const arrivedAt = candidate.targetInformationSection.entryId.toString();
        return entryId ? arrivedAt === entryId : !inParent || inParent.includes(arrivedAt);
    });
    if(!existing && flowsThere.length) throw new Error(`${await describeInformation(user, flow)} already goes from there to the ${flow.targetInformationSection.dataSection} of ${targetResource.name}`);

    const allows = connectionId
        ? await checkFlowConnection(user, { path: informationPath, sourceResourceId: flow.sourceInformationSection.resourceId, targetResourceId: flow.targetInformationSection.resourceId }, connectionId, { addToApi: flow.addToApi })
        : () => true;

    const sent = existing ?? await insertFlow(user, flow.kind, flow.informationId, route, sourceEntryId,
        entryId ?? await getArrivalEntry(user, flow.targetInformationSection.resourceId, flow.targetInformationSection.dataSection, flow.kind, flow.informationId, parentEntryId ?? null)
    );
    if(flow.kind === 'object') await sendContents(user, route, (path, entryId) => allows(path) && !flow.leaveOut?.includes(entryId), informationPath, sourceEntryId, sent.targetInformationSection.entryId.toString());
    return sent;
}

interface FlowRoute {
    sourceInformationSection: DataSectionRef;
    targetInformationSection: DataSectionRef;
    // Null when no connection is needed: inside one resource, or from its parent
    connectionId: string | null;
}

function findFlowsFrom(user: User, sourceEntryId: string, { targetInformationSection, connectionId }: Pick<FlowRoute, 'targetInformationSection' | 'connectionId'>) {
    return InformationFlow.find({
        environmentId: user.environmentId,
        'sourceInformationSection.entryId': sourceEntryId,
        'targetInformationSection.resourceId': targetInformationSection.resourceId,
        'targetInformationSection.dataSection': targetInformationSection.dataSection,
        connectionId
    });
}

function insertFlow(user: User, kind: Kind, informationId: string, route: FlowRoute, sourceEntryId: string, targetEntryId: string) {
    return InformationFlow.create({
        environmentId: user.environmentId,
        kind,
        informationId,
        sourceInformationSection: { ...route.sourceInformationSection, entryId: sourceEntryId },
        targetInformationSection: { ...route.targetInformationSection, entryId: targetEntryId },
        connectionId: route.connectionId
    });
}

async function sendContents(user: User, route: FlowRoute, allows: (path: InformationPath, entryId: string) => boolean, path: InformationPath, sourceObjectEntryId: string, targetObjectEntryId: string) {
    const sourceResource = await findResource(user, route.sourceInformationSection.resourceId);
    if(!sourceResource) return;
    for(const child of getChildEntries(getEntries(sourceResource, route.sourceInformationSection.dataSection), sourceObjectEntryId)) {
        const childEntryId = child.entryId.toString();
        const informationId = child.informationId.toString();
        const childPath = [...path, { kind: child.kind, informationId }];
        if(!allows(childPath, childEntryId)) continue;
        const targetResource = await findResource(user, route.targetInformationSection.resourceId);
        if(!targetResource) return;
        const inObject = getChildEntries(getEntries(targetResource, route.targetInformationSection.dataSection), targetObjectEntryId).map((entry) => entry.entryId.toString());
        const existing = (await findFlowsFrom(user, childEntryId, route)).find((flow) => inObject.includes(flow.targetInformationSection.entryId.toString()));
        const sent = existing ?? await insertFlow(user, child.kind, informationId, route, childEntryId,
            await getArrivalEntry(user, route.targetInformationSection.resourceId, route.targetInformationSection.dataSection, child.kind, informationId, targetObjectEntryId)
        );
        if(child.kind === 'object') await sendContents(user, route, allows, childPath, childEntryId, sent.targetInformationSection.entryId.toString());
    }
}

async function getContentFlows(user: User, flow: IInformationFlow) {
    if(flow.kind !== 'object') return [];
    const getWithin = async ({ resourceId, dataSection, entryId }: IInformationFlow['sourceInformationSection']) => {
        const resource = await findResource(user, resourceId.toString());
        return resource ? getEntriesWithin(getEntries(resource, dataSection), entryId.toString()).map((entry) => entry.entryId) : [];
    };
    return InformationFlow.find({
        environmentId: user.environmentId,
        connectionId: flow.connectionId,
        'sourceInformationSection.entryId': { $in: await getWithin(flow.sourceInformationSection) },
        'targetInformationSection.entryId': { $in: await getWithin(flow.targetInformationSection) }
    });
}

// <-- Sending what was picked -->

async function getConnectionToUse(user: User, { sourceResourceId, targetResourceId }: Direction) {
    const connection = (await getCarryingConnections(user, sourceResourceId, targetResourceId))
        .find((candidate) => getConnectionKindRule(candidate.kind).carriesInformation);
    return connection?.id ?? (await connectParts(user, sourceResourceId, targetResourceId)).id;
}

interface PickedEntry {
    kind: Kind;
    informationId: string;
    entryId: string;
}
export type PickToSend =
    | PickedEntry & { type: 'send', parentEntryId?: string | null, leaveOut?: string[] }
    | PickedEntry & { type: 'linkAgain' }
    | PickedEntry & { type: 'comesFrom' };

export interface PicksToSend {
    sourceInformationSection: DataSectionRef;
    targetInformationSection: DataSectionRef;
    // Without it: the connection between the two, made when there is none
    connectionId?: string | null;
    picks: PickToSend[];
}

// Only in runInTransaction: when a pick is refused, nothing here takes back the picks before it
export async function sendPicks(user: User, { sourceInformationSection, targetInformationSection, connectionId, picks }: PicksToSend) {
    const direction = { sourceResourceId: sourceInformationSection.resourceId, targetResourceId: targetInformationSection.resourceId };
    if(direction.sourceResourceId === direction.targetResourceId) throw new Error("A resource cannot receive from itself");
    await checkPickedOnce(user, targetInformationSection, picks.filter((pick) => pick.type !== 'send'));
    const throughConnectionId = connectionId ?? await getConnectionToUse(user, direction);
    const route: FlowRoute = { sourceInformationSection, targetInformationSection, connectionId: throughConnectionId };
    const flows = [];
    for(const pick of picks) flows.push(await sendPick(user, pick, route));
    return flows;
}

async function sendPick(user: User, pick: PickToSend, route: FlowRoute) {
    if(pick.type === 'linkAgain') return linkAgain(user, pick, route);
    if(pick.type === 'comesFrom') {
        await checkIsHere(user, pick, route.targetInformationSection);
        return addComesFrom(user, { ...route, targetInformationSection: { ...route.targetInformationSection, entryId: pick.entryId } });
    }
    const { kind, informationId, entryId, parentEntryId, leaveOut } = pick;
    return createFlow(user, {
        kind,
        informationId,
        sourceInformationSection: { ...route.sourceInformationSection, entryId },
        targetInformationSection: { ...route.targetInformationSection, parentEntryId },
        connectionId: route.connectionId,
        leaveOut
    });
}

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

async function checkIsHere(user: User, { kind, informationId, entryId }: PickedEntry, targetInformationSection: DataSectionRef) {
    const { resourceId, dataSection } = targetInformationSection;
    const targetResource = await findResource(user, resourceId);
    if(!targetResource) throw new Error("Unknown target");
    if(!findHoldingEntry(targetResource, dataSection, kind, informationId, entryId)) {
        throw new Error(`${targetResource.name} no longer has ${await describeInformation(user, { kind, informationId })} in its ${dataSection}`);
    }
}

// <-- Linking again -->

async function linkAgain(user: User, pick: PickedEntry, route: FlowRoute) {
    const { sourceInformationSection, targetInformationSection, connectionId } = route;
    const { kind, informationId, entryId } = pick;
    await checkIsHere(user, pick, targetInformationSection);
    const { sourceResource, targetResource } = await checkFlowRoute(user, route);
    const name = await describeInformation(user, pick);

    const arriving = await InformationFlow.find({ environmentId: user.environmentId, 'targetInformationSection.entryId': entryId });
    // A pick before this one, or someone else, can have linked it from there already: that is fine
    const linked = arriving.find((flow) =>
        flow.sourceInformationSection.resourceId.toString() === sourceInformationSection.resourceId
        && flow.sourceInformationSection.dataSection === sourceInformationSection.dataSection
        && (flow.connectionId?.toString() ?? null) === connectionId
    );
    if(arriving.length && !linked) throw new Error(`Something already brings ${name} here: it cannot be linked again`);

    let sourceEntryId = linked?.sourceInformationSection.entryId.toString();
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
        sourceInformationSection: { ...sourceInformationSection, entryId: sourceEntryId },
        targetInformationSection: { ...targetInformationSection, entryId },
        connectionId,
        addToApi: true
    });
}

// <-- Comes from -->

export type ChosenKind = { kind: 'api', apiId: string } | { kind: 'unknown' };

export interface ComesFrom {
    targetInformationSection: DataSectionRef & { entryId: string };
    sourceInformationSection: DataSectionRef;
    connectionId?: string | null;
    // Only for an undecided connection: the kind it gets first
    chosenKind?: ChosenKind | null;
}

// Only in runInTransaction: when it fails half way, nothing here takes back what was already changed
export async function addComesFrom(user: User, comesFrom: ComesFrom) {
    const checked = await checkComesFrom(user, comesFrom);
    const { chosenKind, sourceInformationSection, targetInformationSection } = comesFrom;
    if(!chosenKind) return copyComesFrom(user, comesFrom, checked);
    const connectionId = checked.throughConnectionId;
    if(!connectionId) throw new Error("A kind is only chosen for a connection");
    const connection = await getConnectionBetween(user, { sourceResourceId: sourceInformationSection.resourceId, targetResourceId: targetInformationSection.resourceId }, connectionId);
    if(getConnectionKindRule(connection.kind).carriesInformation) throw new Error("The kind of this connection is already chosen");

    await updateConnection(user, connectionId, chosenKind);
    return copyComesFrom(user, comesFrom, checked);
}

async function checkComesFrom(user: User, { targetInformationSection, sourceInformationSection, connectionId }: ComesFrom) {
    const targetResource = await findResource(user, targetInformationSection.resourceId);
    const targetEntries = targetResource ? getEntries(targetResource, targetInformationSection.dataSection) : [];
    const entry = targetEntries.find((candidate) => candidate.entryId.toString() === targetInformationSection.entryId);
    if(!entry) throw new Error("This information is no longer there");
    const informationId = entry.informationId.toString();
    const name = await describeInformation(user, { kind: entry.kind, informationId });
    if(await InformationFlow.exists({ environmentId: user.environmentId, 'targetInformationSection.entryId': entry.entryId })) {
        throw new Error(`Something already brings ${name} here: it cannot come from somewhere else as well`);
    }

    const { path, sourceResource: sender } = await checkFlowRoute(user, { sourceInformationSection, targetInformationSection });
    const throughConnectionId = path === 'connection' ? connectionId ?? null : null;
    if(path === 'connection' && !throughConnectionId) throw new Error("A flow goes through one connection");
    if(entry.kind === 'object' && isOnlyFields(sender.type, sourceInformationSection.dataSection)) {
        throw new Error(`${describeType(sender.type, true)} only holds fields: it cannot send ${name}`);
    }
    if(findHoldingEntry(sender, sourceInformationSection.dataSection, entry.kind, informationId)) {
        throw new Error(`${sender.name} already has ${name} in its ${sourceInformationSection.dataSection}: link it from there instead`);
    }
    return { entry, targetEntries, throughConnectionId };
}

async function copyComesFrom(user: User, { targetInformationSection, sourceInformationSection }: ComesFrom, { entry, targetEntries, throughConnectionId }: Awaited<ReturnType<typeof checkComesFrom>>) {
    const informationId = entry.informationId.toString();

    const objectFlow = entry.parentEntryId ? await InformationFlow.findOne({
        environmentId: user.environmentId,
        'targetInformationSection.entryId': entry.parentEntryId,
        'sourceInformationSection.resourceId': sourceInformationSection.resourceId,
        'sourceInformationSection.dataSection': sourceInformationSection.dataSection,
        connectionId: throughConnectionId
    }) : null;
    const sendingObjectId = objectFlow?.sourceInformationSection.entryId.toString() ?? null;

    const toCopy = [entry, ...getEntriesWithin(targetEntries, targetInformationSection.entryId)];
    const own = { kind: entry.kind, informationId };
    const objectPath = objectFlow ? await getFlowPath(user, objectFlow) : [];
    const paths = new Map<string, InformationPath>([[targetInformationSection.entryId, [...objectPath, own]]]);
    for(const child of toCopy.slice(1)) {
        paths.set(child.entryId.toString(), [...paths.get(child.parentEntryId!.toString())!, { kind: child.kind, informationId: child.informationId.toString() }]);
    }
    const connection = throughConnectionId
        ? await getFlowConnection(user, { sourceResourceId: sourceInformationSection.resourceId, targetResourceId: targetInformationSection.resourceId }, throughConnectionId)
        : undefined;
    const apiId = connection && getConnectionKindRule(connection.kind).throughApiOfSource && 'apiId' in connection ? connection.apiId : null;

    const copies: IEntry[] = [];
    const copyIds = new Map<string, string>();
    for(const copiedEntry of toCopy) {
        const entryId = copiedEntry.entryId.toString();
        const parentCopyId = copiedEntry === entry ? sendingObjectId : copyIds.get(copiedEntry.parentEntryId!.toString())!;
        const copyId = await pushEntry(user, sourceInformationSection.resourceId, sourceInformationSection.dataSection, copiedEntry.kind, copiedEntry.informationId.toString(), parentCopyId);
        copyIds.set(entryId, copyId);
        copies.push({ entryId: new Types.ObjectId(copyId), kind: copiedEntry.kind, informationId: copiedEntry.informationId, parentEntryId: parentCopyId ? new Types.ObjectId(parentCopyId) : null });
    }
    if(apiId) await carryCopiedEntries(user, apiId, objectPath, copies);
    if(connection) {
        for(const copiedPath of paths.values()) await checkConnectionAllows(user, connection, copiedPath);
    }
    const route: FlowRoute = {
        sourceInformationSection: { resourceId: sourceInformationSection.resourceId, dataSection: sourceInformationSection.dataSection },
        targetInformationSection: { resourceId: targetInformationSection.resourceId, dataSection: targetInformationSection.dataSection },
        connectionId: throughConnectionId
    };
    const flows = [];
    for(const copiedEntry of toCopy) {
        const entryId = copiedEntry.entryId.toString();
        flows.push(await insertFlow(user, copiedEntry.kind, copiedEntry.informationId.toString(), route, copyIds.get(entryId)!, entryId));
    }
    return flows[0]!;
}

// <-- Moving to another connection -->

// Only in runInTransaction: the flows are moved first, and checked where they are then
export async function moveFlowToConnection(user: User, flowId: string, connectionId: string) {
    const flow = await InformationFlow.findOne({ _id: flowId, environmentId: user.environmentId });
    if(!flow) return undefined;
    if((await getFlowPath(user, flow)).length > 1) {
        throw new Error(`${await getInformationName(user, flow.kind, flow.informationId.toString())} goes along in an object: move the object instead`);
    }
    const connection = await getFlowConnection(user, { sourceResourceId: flow.sourceInformationSection.resourceId.toString(), targetResourceId: flow.targetInformationSection.resourceId.toString() }, connectionId);

    const movedIds = [flow, ...await getContentFlows(user, flow)].map((moved) => moved._id);
    await InformationFlow.updateMany({ _id: { $in: movedIds }, environmentId: user.environmentId }, { $set: { connectionId } });

    const movedFlows = await InformationFlow.find({ _id: { $in: movedIds }, environmentId: user.environmentId });
    for(const moved of movedFlows) {
        await checkConnectionAllows(user, connection, await getFlowPath(user, moved));
        await checkNotThereYet(user, moved, movedFlows);
    }
    return movedFlows.find((moved) => moved.id === flow.id);
}

async function checkNotThereYet(user: User, flow: IInformationFlow, movedFlows: { _id: Types.ObjectId }[]) {
    const { dataSection } = flow.targetInformationSection;
    const resourceId = flow.targetInformationSection.resourceId.toString();
    const flowsThere = await findFlowsFrom(user, flow.sourceInformationSection.entryId.toString(), { targetInformationSection: { resourceId, dataSection }, connectionId: flow.connectionId?.toString() ?? null });
    // What moved together does not count: an entry can arrive twice in one object
    if(flowsThere.every((there) => movedFlows.some((moved) => moved._id.equals(there._id)))) return;
    const name = await getInformationName(user, flow.kind, flow.informationId.toString());
    const targetResource = await findResource(user, resourceId);
    throw new Error(`${name} already goes from there to the ${dataSection} of ${targetResource?.name} through this connection`);
}

// <-- Removing -->

async function removeWithContents(user: User, flows: (IInformationFlow & { _id: Types.ObjectId })[]) {
    // All of them before any is removed: they are found through the flow of their object
    const contentFlows = [];
    for(const flow of flows) contentFlows.push(...await getContentFlows(user, flow));
    await InformationFlow.deleteMany({ environmentId: user.environmentId, _id: { $in: [...flows, ...contentFlows].map((removed) => removed._id) } });
}

export async function removeInformationFlows(user: User, flowIds: string[]) {
    if(await isInAnotherEnvironment(user, InformationFlow, flowIds)) throw new Error("This flow is in another environment");
    await removeWithContents(user, await InformationFlow.find({ _id: { $in: flowIds }, environmentId: user.environmentId }));
}

async function checkDirection(user: User, { sourceResourceId, targetResourceId }: Direction) {
    if(sourceResourceId === targetResourceId) throw new Error("Choose two different resources");
    if(await isInAnotherEnvironment(user, Resource, [sourceResourceId, targetResourceId])) throw new Error("This resource is in another environment");
}

export async function removeFlowsBetween(user: User, direction: Direction) {
    await checkDirection(user, direction);
    await InformationFlow.deleteMany({ environmentId: user.environmentId, 'sourceInformationSection.resourceId': direction.sourceResourceId, 'targetInformationSection.resourceId': direction.targetResourceId });
}

export async function removeFlowsNotAllowed(user: User, connection: Connection) {
    const allows = await getConnectionAllows(user, connection);
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId: connection.id });
    const notAllowed: typeof flows = [];
    for(const flow of flows) if(!allows(await getFlowPath(user, flow))) notAllowed.push(flow);
    await removeWithContents(user, notAllowed);
}

export async function deleteConnectionWithFlows(user: User, connectionId: string) {
    await InformationFlow.deleteMany({ environmentId: user.environmentId, connectionId });
    return deleteConnection(user, connectionId);
}

export async function removeOneConnection(user: User, connectionId: string) {
    if(await isConnectionInAnotherEnvironment(user, connectionId)) throw new Error("This connection is in another environment");
    const connection = await getConnection(user, connectionId);
    if(!connection) return;
    const { sourceResource, targetResource } = connection;
    if(!canHaveSeveralConnections(sourceResource.type, targetResource.type)) throw new Error("There can only be one connection between these two in this direction: remove the connected resource instead");
    await deleteConnectionWithFlows(user, connectionId);
    await connectParts(user, sourceResource.id, targetResource.id);
}

export async function disconnectResources(user: User, direction: Direction) {
    await checkDirection(user, direction);
    for(const connection of await getConnectionsBetween(user, direction.sourceResourceId, direction.targetResourceId)) {
        await deleteConnectionWithFlows(user, connection.id);
    }
}
