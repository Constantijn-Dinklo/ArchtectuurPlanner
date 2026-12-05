// A connection is a directed link from one part of the landscape to another: how things can get from the source to
// the target. Every relation (a field or object moving from one part to another) goes through one connection.
// What each kind of connection allows is set in CONNECTION_KINDS below, so the rest of the app asks this table instead
// of checking kinds itself. The same table as the backend (backend/src/types/connection.type.ts), plus how a kind is shown

import type { ResourceType } from "./resource.type";

// What a connection or relation end can be: a resource that is connected, or one that holds information
export type PartType = ResourceType;

export interface PartRef {
    id: string;
    type: PartType;
}

interface ConnectionKindRule {
    // For the user, e.g. "By hand"
    label: string;
    icon: string;
    // On an arrow, e.g. "2 DB"
    shortLabel: string;
    // A link between systems (an api, a database connection) is a solid line; any other way is dashed
    systemLink: boolean;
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

// How it gets there. 'unknown' says something gets there but nobody knows how yet
// 'undecided' says the two are connected, but how has not been chosen yet: nothing can go through it until it has
export const CONNECTION_KINDS = {
    api: {
        label: 'API', icon: 'pi pi-globe', shortLabel: 'API', systemLink: true,
        bothEndsAre: ['application', 'external', 'script'], throughApiOfSource: true, carriesInformation: true
    },
    database: {
        label: 'Database', icon: 'pi pi-database', shortLabel: 'DB', systemLink: true,
        oneEndIs: ['database'], carriesInformation: true, pickedWhenConnecting: true
    },
    file: {
        label: 'File', icon: 'pi pi-file', shortLabel: 'file', systemLink: false,
        oneEndIs: ['fileLocation'], carriesInformation: true, pickedWhenConnecting: true
    },
    manual: {
        label: 'By hand', icon: 'pi pi-user', shortLabel: 'by hand', systemLink: false,
        carriesInformation: true
    },
    unknown: {
        label: 'Unknown', icon: 'pi pi-question-circle', shortLabel: 'unknown', systemLink: false,
        carriesInformation: true
    },
    undecided: {
        label: 'Not chosen yet', icon: 'pi pi-minus', shortLabel: 'not chosen yet', systemLink: false,
        bothEndsAre: ['application', 'external', 'script'], carriesInformation: false, pickedWhenConnecting: true
    }
} as const satisfies Record<string, ConnectionKindRule>;

export type ConnectionKind = keyof typeof CONNECTION_KINDS;
export const CONNECTION_KIND_NAMES = Object.keys(CONNECTION_KINDS) as ConnectionKind[];

export function getConnectionKindRule(kind: ConnectionKind): ConnectionKindRule {
    return CONNECTION_KINDS[kind] ?? CONNECTION_KINDS.unknown;
}

// The label and icon of a kind
export function getConnectionKindInfo(kind: ConnectionKind) {
    const rule = getConnectionKindRule(kind);
    return { kind, label: rule.label, icon: rule.icon };
}

// Whether a connection of this kind can go between these two types
export function allowsEnds(kind: ConnectionKind, sourceType: ResourceType | undefined, targetType: ResourceType | undefined) {
    if (!sourceType || !targetType) return false;
    const rule = getConnectionKindRule(kind);
    const ends = [sourceType, targetType];
    if (rule.oneEndIs && !ends.some(type => rule.oneEndIs!.includes(type))) return false;
    if (rule.bothEndsAre && !ends.every(type => rule.bothEndsAre!.includes(type))) return false;
    return true;
}

// The kinds a connection between these two types can have
export function getAllowedKinds(sourceType: ResourceType | undefined, targetType: ResourceType | undefined) {
    return CONNECTION_KIND_NAMES.filter(kind => allowsEnds(kind, sourceType, targetType));
}

// The kinds to choose from for a connection between these two types, with the kind it has now even when that no
// longer fits, so it can still be shown
export function getKindOptions(sourceType: ResourceType | undefined, targetType: ResourceType | undefined, current?: ConnectionKind) {
    return CONNECTION_KIND_NAMES
        .filter(kind => kind === current || allowsEnds(kind, sourceType, targetType))
        .map(getConnectionKindInfo);
}

// The kind two resources get when they are connected without saying how: a database connection when a database is
// involved, a file connection for a file location, otherwise undecided. Unknown when none of these fits
export function getKindWhenConnecting(sourceType: ResourceType | undefined, targetType: ResourceType | undefined): ConnectionKind {
    return CONNECTION_KIND_NAMES.find(kind =>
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

// What is needed to make a connection
export type ConnectionInput =
    | { kind: 'api', source: PartRef, target: PartRef, description?: string, apiId: string }
    | { kind: Exclude<ConnectionKind, 'api'>, source: PartRef, target: PartRef, description?: string };

// What can change: how it gets there and the description. The ends stay the same
export type ConnectionPatch =
    | { kind: 'api', apiId: string, description?: string }
    | { kind?: Exclude<ConnectionKind, 'api'>, description?: string };
