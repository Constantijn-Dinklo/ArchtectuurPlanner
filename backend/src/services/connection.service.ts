import { UserJwtPayload } from "../middelware";
import Api from "../models/api.model";
import Connection, { CONNECTION_MODELS, IConnection } from "../models/connection.model";
import InformationFlow from "../models/information/informationFlow.model";
import { getFlowPath } from "./informationFlow.service";
import { findResource, getResourceType, InformationPath } from "./resource.service";
import { getApiCarries } from "./api.service";
import { isInAnotherEnvironment } from "./environment.service";
import { getChildRule } from "../types/resource.type";
import {
    Connection as ConnectionType,
    ConnectionInput,
    ConnectionKind,
    getConnectionKindRule,
    getKindProblem,
    getKindWhenConnecting,
    isConnectionKind,
    PART_TYPES,
    PartRef,
    PartType
} from "../types/connection.type";

type User = Pick<UserJwtPayload, 'environmentId'>;

function toConnection(document: IConnection): ConnectionType {
    const base = {
        id: document._id.toString(),
        sourceResource: { id: document.sourceResource.id.toString(), type: document.sourceResource.type },
        targetResource: { id: document.targetResource.id.toString(), type: document.targetResource.type },
        description: document.description ?? ''
    };
    if(document.kind === 'api') return { ...base, kind: 'api', apiId: (document as any).apiId.toString() };
    return { ...base, kind: document.kind };
}

// <-- Reading -->

export async function getConnections(user: User) {
    const documents = await Connection.find({ environmentId: user.environmentId });
    return documents.map(toConnection);
}

export async function getConnection(user: User, connectionId: string) {
    const document = await Connection.findOne({ _id: connectionId, environmentId: user.environmentId });
    return document ? toConnection(document) : undefined;
}

export function isConnectionInAnotherEnvironment(user: User, connectionId: string) {
    return isInAnotherEnvironment(user, Connection, [connectionId]);
}

export async function getConnectionsBetween(user: User, sourceResourceId: string, targetResourceId: string, bothDirections = false) {
    const ends = [{ 'sourceResource.id': sourceResourceId, 'targetResource.id': targetResourceId }];
    if(bothDirections) ends.push({ 'sourceResource.id': targetResourceId, 'targetResource.id': sourceResourceId });
    const documents = await Connection.find({ environmentId: user.environmentId, $or: ends });
    return documents.map(toConnection);
}

export async function getPartConnections(user: User, partId: string) {
    const documents = await Connection.find({
        environmentId: user.environmentId,
        $or: [{ 'sourceResource.id': partId }, { 'targetResource.id': partId }]
    });
    return documents.map(toConnection);
}

export async function getHolderIds(user: User, partId: string) {
    const resource = await findResource(user, partId);
    if(!resource?.parentId) return [partId];
    const parent = await findResource(user, resource.parentId.toString());
    return parent && getChildRule(parent.type, resource.type)?.connectedThroughParent ? [partId, parent._id.toString()] : [partId];
}

export async function getCarryingConnections(user: User, sourceResourceId: string, targetResourceId: string) {
    const documents = await Connection.find({
        environmentId: user.environmentId,
        'sourceResource.id': { $in: await getHolderIds(user, sourceResourceId) },
        'targetResource.id': { $in: await getHolderIds(user, targetResourceId) }
    });
    return documents.map(toConnection);
}

// <-- Checking -->

async function getPartType(user: User, partId: string): Promise<PartType | undefined> {
    const resourceType = await getResourceType(user, partId);
    return PART_TYPES.includes(resourceType as PartType) ? resourceType as PartType : undefined;
}

function parsePart(value: any, name: string): PartRef {
    if(typeof value?.id !== 'string' || !PART_TYPES.includes(value?.type)) throw new Error(`The ${name} of the connection is missing`);
    return { id: value.id, type: value.type };
}

function parseKind(value: unknown): ConnectionKind {
    if(!isConnectionKind(value)) throw new Error("Unknown kind of connection");
    return value;
}

export function parseConnectionInput(body: any): ConnectionInput {
    const kind = parseKind(body?.kind);
    const sourceResource = parsePart(body?.sourceResource, 'source');
    const targetResource = parsePart(body?.targetResource, 'target');
    const description = typeof body?.description === 'string' ? body.description : undefined;
    if(kind === 'api') {
        if(typeof body?.apiId !== 'string') throw new Error("Choose the api the connection goes through");
        return { kind, sourceResource, targetResource, description, apiId: body.apiId };
    }
    return { kind, sourceResource, targetResource, description };
}

async function checkConnection(user: User, input: ConnectionInput) {
    if(input.sourceResource.id === input.targetResource.id) throw new Error("A part cannot be connected to itself");

    for(const [end, name] of [[input.sourceResource, 'source'], [input.targetResource, 'target']] as const) {
        if(await getPartType(user, end.id) !== end.type) throw new Error(`The ${name} of the connection does not exist`);
    }

    const problem = getKindProblem(input.kind, input.sourceResource.type, input.targetResource.type);
    if(problem) throw new Error(problem);

    if(getConnectionKindRule(input.kind).throughApiOfSource) {
        const apiId = 'apiId' in input ? input.apiId : undefined;
        const api = await Api.findOne({ _id: apiId, environmentId: user.environmentId });
        if(!api || api.ownerId.toString() !== input.sourceResource.id) {
            throw new Error("The api of an api connection belongs to its source");
        }
    }
}

// <-- Changing -->

export async function createConnection(user: User, input: ConnectionInput) {
    await checkConnection(user, input);
    const document = new CONNECTION_MODELS[input.kind]({
        environmentId: user.environmentId,
        ...input,
        description: input.description ?? ''
    });
    await document.save();
    return toConnection(document);
}

export async function updateConnection(user: User, connectionId: string, body: any) {
    const document = await Connection.findOne({ _id: connectionId, environmentId: user.environmentId });
    if(!document) return undefined;
    const existing = toConnection(document);

    const input = parseConnectionInput({
        ...existing,
        kind: body?.kind ?? existing.kind,
        apiId: body?.apiId ?? (existing.kind === 'api' ? existing.apiId : undefined),
        description: body?.description ?? existing.description
    });
    await checkConnection(user, input);

    const allows = await getConnectionAllows(user, input);
    const flows = await InformationFlow.find({ environmentId: user.environmentId, connectionId });
    let blocked = 0;
    for(const flow of flows) if(!allows(await getFlowPath(user, flow))) blocked++;
    if(blocked) throw new Error(`${blocked} piece(s) of information go through this connection that cannot go through this kind of connection: remove them first, or choose another kind`);

    // replaceOne does not check the schema of the new kind, so it is validated here first
    const replacement = new CONNECTION_MODELS[input.kind]({ _id: document._id, environmentId: document.environmentId, ...input });
    await replacement.validate();
    await Connection.replaceOne(
        { _id: document._id },
        { ...replacement.toObject(), createdAt: document.get('createdAt') }
    );
    return getConnection(user, connectionId);
}

export async function connectParts(user: User, sourceResourceId: string, targetResourceId: string) {
    const toEnd = async (partId: string): Promise<PartRef> => {
        const holderIds = await getHolderIds(user, partId);
        const id = holderIds[holderIds.length - 1]!;
        const type = await getPartType(user, id);
        if(!type) throw new Error("Unknown part to connect");
        return { id, type };
    };
    const sourceResource = await toEnd(sourceResourceId);
    const targetResource = await toEnd(targetResourceId);

    const [existing] = await getConnectionsBetween(user, sourceResource.id, targetResource.id);
    if(existing) return existing;

    const kind = getKindWhenConnecting(sourceResource.type, targetResource.type);
    if(getConnectionKindRule(kind).throughApiOfSource) throw new Error("Choose the api the connection goes through");
    return createConnection(user, { kind: kind as Exclude<ConnectionKind, 'api'>, sourceResource, targetResource });
}

export async function deletePartConnections(user: User, partIds: string[]) {
    await Connection.deleteMany({
        environmentId: user.environmentId,
        $or: [{ 'sourceResource.id': { $in: partIds } }, { 'targetResource.id': { $in: partIds } }]
    });
}

export async function getConnectionAllows(user: User, connection: ConnectionType | ConnectionInput): Promise<(path: InformationPath) => boolean> {
    const rule = getConnectionKindRule(connection.kind);
    if(!rule.carriesInformation) return () => false;
    if(!rule.throughApiOfSource) return () => true;
    return 'apiId' in connection ? getApiCarries(user, connection.apiId) : () => false;
}

export async function getApiConnections(user: User, apiId: string) {
    const documents = await Connection.find({ environmentId: user.environmentId, kind: 'api', apiId });
    return documents.map(toConnection);
}

// Leaves the flows through it: use deleteConnectionWithFlows (informationFlow.service)
export async function deleteConnection(user: User, connectionId: string) {
    const deleted = await Connection.findOneAndDelete({ _id: connectionId, environmentId: user.environmentId });
    return deleted ? toConnection(deleted) : undefined;
}
