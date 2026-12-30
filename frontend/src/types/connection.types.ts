// Keep CONNECTION_KINDS equal to backend/src/types/connection.type.ts

import type { ResourceType } from "./resource.type";

export type PartType = ResourceType;

export interface PartRef {
    id: string;
    type: PartType;
}

interface ConnectionKindRule {
    label: string;
    icon: string;
    // On an arrow, e.g. "2 DB"
    shortLabel: string;
    // Drawn as a solid line; any other kind is dashed
    systemLink: boolean;
    // At least one end is one of these types
    oneEndIs?: readonly ResourceType[];
    // Both ends are one of these types
    bothEndsAre?: readonly ResourceType[];
    // Goes through one api of its source, so it needs an apiId
    throughApiOfSource?: boolean;
    // False when nothing can go through it yet: the kind is not chosen
    carriesInformation: boolean;
    // Used when two resources are connected without saying how: the first kind that fits both ends
    pickedWhenConnecting?: boolean;
}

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

export function getConnectionKindInfo(kind: ConnectionKind) {
    const rule = getConnectionKindRule(kind);
    return { kind, label: rule.label, icon: rule.icon };
}

export function allowsEnds(kind: ConnectionKind, sourceType: ResourceType | undefined, targetType: ResourceType | undefined) {
    if (!sourceType || !targetType) return false;
    const rule = getConnectionKindRule(kind);
    const ends = [sourceType, targetType];
    if (rule.oneEndIs && !ends.some(type => rule.oneEndIs!.includes(type))) return false;
    if (rule.bothEndsAre && !ends.every(type => rule.bothEndsAre!.includes(type))) return false;
    return true;
}

export function getAllowedKinds(sourceType: ResourceType | undefined, targetType: ResourceType | undefined) {
    return CONNECTION_KIND_NAMES.filter(kind => allowsEnds(kind, sourceType, targetType));
}

export function getKindOptions(sourceType: ResourceType | undefined, targetType: ResourceType | undefined, current?: ConnectionKind) {
    return CONNECTION_KIND_NAMES
        .filter(kind => kind === current || allowsEnds(kind, sourceType, targetType))
        .map(getConnectionKindInfo);
}

export function getKindWhenConnecting(sourceType: ResourceType | undefined, targetType: ResourceType | undefined): ConnectionKind {
    return CONNECTION_KIND_NAMES.find(kind =>
        getConnectionKindRule(kind).pickedWhenConnecting && allowsEnds(kind, sourceType, targetType)
    ) ?? 'unknown';
}

interface ConnectionBase {
    id: string;
    sourceResource: PartRef;
    targetResource: PartRef;
    description: string;
}

export type ApiConnection = ConnectionBase & { kind: 'api', apiId: string };
export type PlainConnection = ConnectionBase & { kind: Exclude<ConnectionKind, 'api'> };
export type Connection = ApiConnection | PlainConnection;

export type ConnectionInput =
    | { kind: 'api', sourceResource: PartRef, targetResource: PartRef, description?: string, apiId: string }
    | { kind: Exclude<ConnectionKind, 'api'>, sourceResource: PartRef, targetResource: PartRef, description?: string };

export type ConnectionPatch =
    | { kind: 'api', apiId: string, description?: string }
    | { kind?: Exclude<ConnectionKind, 'api'>, description?: string };
