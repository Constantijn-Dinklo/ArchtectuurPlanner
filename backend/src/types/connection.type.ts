// A connection is a directed link from one part of the landscape to another: how things can get from the source to
// the target. These types are what the rest of the backend works with, so they do not depend on how connections are stored.
// What each kind of connection allows is set in CONNECTION_KINDS below, so the rest of the backend asks this table
// instead of checking kinds itself. The same table as the frontend (frontend/src/types/connection.types.ts)

import { CONNECTION_END_TYPES, describeType, isHolder, RESOURCE_TYPE_NAMES, RESOURCE_TYPES, ResourceType } from './resource.type';

// What the end of a connection or flow can be: a resource a connection ends at (a database, a file location), or
// one that holds information (a table, reached through its database). A server is never an end: it follows from the
// parents
export const PART_TYPES = RESOURCE_TYPE_NAMES.filter((type) => isHolder(type) || CONNECTION_END_TYPES.includes(type));
export type PartType = ResourceType;

export interface PartRef {
    id: string;
    type: PartType;
}

// What a kind of connection allows
interface ConnectionKindRule {
    // One of its ends is one of these types: a database connection goes to or from a database
    oneEndIs?: readonly ResourceType[];
    // Both its ends are one of these types
    bothEndsAre?: readonly ResourceType[];
    // It goes through one api of its source, so it needs that api (apiId)
    throughApiOfSource?: boolean;
    // Whether information can go through it. Not through a connection of which the way is not chosen yet
    carriesInformation: boolean;
    // Picked when two resources are connected without saying how: the first of these that fits the two ends
    pickedWhenConnecting?: boolean;
}

// How it gets there. There is one connection per way and direction: two applications linked by three apis have three
// connections, and an application that reads and writes a database has two (database -> application, application ->
// database). Grouping them is up to the frontend.
// 'unknown' says something gets there but nobody knows how yet. 'undecided' says two applications, external elements
// or scripts are connected, but how has not been chosen yet: nothing can go through it until it has
export const CONNECTION_KINDS = {
    api: { bothEndsAre: ['application', 'external', 'script'], throughApiOfSource: true, carriesInformation: true },
    database: { oneEndIs: ['database'], carriesInformation: true, pickedWhenConnecting: true },
    file: { oneEndIs: ['fileLocation'], carriesInformation: true, pickedWhenConnecting: true },
    manual: { carriesInformation: true },
    unknown: { carriesInformation: true },
    undecided: { bothEndsAre: ['application', 'external', 'script'], carriesInformation: false, pickedWhenConnecting: true }
} as const satisfies Record<string, ConnectionKindRule>;

export type ConnectionKind = keyof typeof CONNECTION_KINDS;
export const CONNECTION_KIND_NAMES = Object.keys(CONNECTION_KINDS) as ConnectionKind[];

export function getConnectionKindRule(kind: ConnectionKind): ConnectionKindRule {
    return CONNECTION_KINDS[kind];
}

export function isConnectionKind(value: unknown): value is ConnectionKind {
    return CONNECTION_KIND_NAMES.includes(value as ConnectionKind);
}

// Why a connection of this kind cannot go between these two types, or undefined when it can
export function getKindProblem(kind: ConnectionKind, sourceType: ResourceType, targetType: ResourceType): string | undefined {
    const rule = getConnectionKindRule(kind);
    const ends = [sourceType, targetType];
    if(rule.oneEndIs && !ends.some((type) => rule.oneEndIs!.includes(type))) {
        return `A ${kind} connection has ${rule.oneEndIs.map((type) => describeType(type)).join(' or ')} on one of its ends`;
    }
    if(rule.bothEndsAre && !ends.every((type) => rule.bothEndsAre!.includes(type))) {
        const names = rule.bothEndsAre.map((type) => `${RESOURCE_TYPES[type].label.toLowerCase()}s`);
        return `A ${kind} connection only goes between ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
    }
    return undefined;
}

export function allowsEnds(kind: ConnectionKind, sourceType: ResourceType, targetType: ResourceType) {
    return !getKindProblem(kind, sourceType, targetType);
}

// Whether there can be several ways from the one to the other, each a connection of its own, or none chosen yet
// (undecided). A database or file location has one connection in each direction instead
export function canHaveWays(sourceType: ResourceType, targetType: ResourceType) {
    return allowsEnds('undecided', sourceType, targetType);
}

// The kind two resources get when they are connected without saying how: a database connection when a database is
// involved, a file connection for a file location, otherwise undecided. Unknown when none of these fits
export function getKindWhenConnecting(sourceType: ResourceType, targetType: ResourceType): ConnectionKind {
    return CONNECTION_KIND_NAMES.find((kind) =>
        getConnectionKindRule(kind).pickedWhenConnecting && allowsEnds(kind, sourceType, targetType)
    ) ?? 'unknown';
}

interface ConnectionBase {
    id: string;
    source: PartRef;
    target: PartRef;
    description: string;
}

// Only the fields a kind needs. An api connection goes through one api of its source
export type ApiConnection = ConnectionBase & { kind: 'api', apiId: string };
export type PlainConnection = ConnectionBase & { kind: Exclude<ConnectionKind, 'api'> };
export type Connection = ApiConnection | PlainConnection;

// What is needed to make a connection, or to change one
export type ConnectionInput =
    | { kind: 'api', source: PartRef, target: PartRef, description?: string, apiId: string }
    | { kind: Exclude<ConnectionKind, 'api'>, source: PartRef, target: PartRef, description?: string };
