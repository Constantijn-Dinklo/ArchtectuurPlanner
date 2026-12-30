import { CONNECTION_END_TYPES, describeType, isHolder, RESOURCE_TYPE_NAMES, RESOURCE_TYPES, ResourceType } from './resource.type';

export const PART_TYPES = RESOURCE_TYPE_NAMES.filter((type) => isHolder(type) || CONNECTION_END_TYPES.includes(type));
export type PartType = ResourceType;

export interface PartRef {
    id: string;
    type: PartType;
}

interface ConnectionKindRule {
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

// Keep equal to frontend/src/types/connection.types.ts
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

export function canHaveSeveralConnections(sourceType: ResourceType, targetType: ResourceType) {
    return allowsEnds('undecided', sourceType, targetType);
}

export function getKindWhenConnecting(sourceType: ResourceType, targetType: ResourceType): ConnectionKind {
    return CONNECTION_KIND_NAMES.find((kind) =>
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
