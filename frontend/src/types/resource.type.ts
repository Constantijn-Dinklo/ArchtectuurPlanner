// Everything in the landscape is a resource: a server, an application, a script in it, a database, a table in it, ...
// What each type of resource can do is set in RESOURCE_TYPES below, so the rest of the app asks this table instead of
// checking types itself. The same table as the backend (backend/src/types/resource.type.ts), plus how a type is shown

export const RESOURCE_TYPE_NAMES = ['server', 'application', 'database', 'fileLocation', 'external', 'script', 'file', 'table'] as const;
export type ResourceType = typeof RESOURCE_TYPE_NAMES[number];

// Where a resource holds information, and which way information can go from there: out of it (sends), into it
// (receives), or both. A table or file is written to and read from, so what it contains goes both ways
interface SlotRule {
    label: string;
    sends: boolean;
    receives: boolean;
    // An input goes when the last relation that brings it is removed
    removedWithLastRelation?: boolean;
    // What an external element receives is exactly what the relations to it bring, so it is never changed by hand
    followsRelations?: boolean;
}

export const SLOTS = {
    input: { label: 'Input', sends: false, receives: true, removedWithLastRelation: true },
    output: { label: 'Output', sends: true, receives: false },
    contains: { label: 'Contains', sends: true, receives: true },
    provides: { label: 'Provides', sends: true, receives: false },
    receives: { label: 'Receives', sends: false, receives: true, followsRelations: true }
} as const satisfies Record<string, SlotRule>;

export type Slot = keyof typeof SLOTS;

export function getSlotRule(slot: Slot): SlotRule {
    return SLOTS[slot];
}

// What a parent says about a type of resource inside it
export interface ChildRule {
    // A connection from outside the parent ends at the parent, not at the child: you connect to a database or file
    // location once. From inside the parent the child is connected directly
    connectedThroughParent?: boolean;
}

// How a resource is drawn on the canvas:
// - 'node': a node of its own
// - 'row': a row inside the node of its parent, with handles of its own, so edges go to the row
// - 'table': a table card laid out inside its database. It has no edges of its own: they go to the database
export type ResourceDisplay = 'node' | 'row' | 'table';

export interface ResourceTypeRule {
    // For the user, e.g. "File location"
    label: string;
    icon: string;
    display: ResourceDisplay;
    // Whether it can be on its own, without a parent
    standalone: boolean;
    // Where it holds information; no slots means it holds no information itself
    slots: Slot[];
    // A table only holds fields (its columns): an object that goes into it gives a column for each of its fields
    onlyFields?: boolean;
    // Information that goes from one of its slots to another without a connection
    internalFlows: { from: Slot, to: Slot }[];
    // The types of resource it can hold
    children: Partial<Record<ResourceType, ChildRule>>;
}

export const RESOURCE_TYPES: Record<ResourceType, ResourceTypeRule> = {
    server: {
        label: 'Server',
        icon: 'pi pi-server',
        display: 'node',
        standalone: true,
        slots: [],
        internalFlows: [],
        children: { application: {}, database: {}, fileLocation: {} }
    },
    application: {
        label: 'Application',
        icon: 'pi pi-desktop',
        display: 'node',
        standalone: true,
        slots: ['input', 'output'],
        internalFlows: [{ from: 'input', to: 'output' }],
        children: { script: {} }
    },
    database: {
        label: 'Database',
        icon: 'pi pi-database',
        display: 'node',
        standalone: true,
        slots: [],
        internalFlows: [],
        children: { table: { connectedThroughParent: true } }
    },
    fileLocation: {
        label: 'File location',
        icon: 'pi pi-folder',
        display: 'node',
        standalone: true,
        slots: [],
        internalFlows: [],
        children: { file: { connectedThroughParent: true }, script: {} }
    },
    external: {
        label: 'External element',
        icon: 'pi pi-globe',
        display: 'node',
        standalone: true,
        slots: ['provides', 'receives'],
        internalFlows: [],
        children: {}
    },
    script: {
        label: 'Script',
        icon: 'pi pi-code',
        display: 'row',
        standalone: false,
        slots: ['input', 'output'],
        internalFlows: [{ from: 'input', to: 'output' }],
        children: {}
    },
    file: {
        label: 'File',
        icon: 'pi pi-file',
        display: 'row',
        standalone: false,
        slots: ['contains'],
        internalFlows: [],
        children: {}
    },
    table: {
        label: 'Table',
        icon: 'pi pi-table',
        display: 'table',
        standalone: false,
        slots: ['contains'],
        onlyFields: true,
        internalFlows: [],
        children: {}
    }
};

// <-- A resource -->

export interface SlotInformation {
    fieldIds: string[];
    objectIds: string[];
}

export type ApplicationHosting = 'unknown' | 'saas' | 'onPremise';
export type ExternalKind = 'unknown' | 'system' | 'database' | 'file' | 'organisation';
export type FileType = 'excel' | 'csv' | 'word' | 'pdf' | 'other';

export interface Resource {
    id: string;
    type: ResourceType;
    name: string;
    description: string;
    // The resource it is inside of; null when it is on its own
    parentId: string | null;
    // Only the slots of its type are there
    information: Partial<Record<Slot, SlotInformation>>;

    // The fields only some types have
    // Application
    version?: string;
    developer?: string;
    hosting?: ApplicationHosting;
    websiteUrl?: string;
    // Database
    engine?: string;
    // Server
    ip?: string;
    // External element
    externalOrganisation?: string;
    owner?: string;
    kind?: ExternalKind;
    // File
    fileType?: FileType;
}

export type Kind = 'field' | 'object';

// <-- Questions answered from the table -->

export function getTypeLabel(type: ResourceType) {
    return RESOURCE_TYPES[type].label;
}

export function isResourceType(value: unknown): value is ResourceType {
    return RESOURCE_TYPE_NAMES.includes(value as ResourceType);
}

// A holder holds information: only holders are the ends of relations
export function isHolder(type: ResourceType) {
    return RESOURCE_TYPES[type].slots.length > 0;
}

export function getChildRule(parentType: ResourceType, childType: ResourceType): ChildRule | undefined {
    return RESOURCE_TYPES[parentType].children[childType];
}

// The types a resource of this type can be inside of
export function getParentTypes(type: ResourceType) {
    return RESOURCE_TYPE_NAMES.filter((parentType) => getChildRule(parentType, type));
}

// The types a resource of this type can hold
export function getChildTypes(type: ResourceType) {
    return Object.keys(RESOURCE_TYPES[type].children) as ResourceType[];
}

// Whether a connection can end at a resource of this type: a holder that is not reached through its parent, or a
// parent through which holders are reached (a database, a file location). A server is never an end
export function isConnectionEndType(type: ResourceType) {
    const reachedThroughParent = getParentTypes(type).some((parentType) => getChildRule(parentType, type)?.connectedThroughParent);
    const reachesChildren = Object.values(RESOURCE_TYPES[type].children).some((rule) => rule?.connectedThroughParent);
    return (isHolder(type) && !reachedThroughParent) || reachesChildren;
}

export const CONNECTION_END_TYPES = RESOURCE_TYPE_NAMES.filter(isConnectionEndType);

// Where information goes in a resource that receives it, and where it comes from in a resource that sends it
export function getReceivingSlot(type: ResourceType): Slot | undefined {
    return RESOURCE_TYPES[type].slots.find((slot) => SLOTS[slot].receives);
}

export function getSendingSlots(type: ResourceType): Slot[] {
    return RESOURCE_TYPES[type].slots.filter((slot) => SLOTS[slot].sends);
}

// Whether information can go from one slot to another inside a resource of this type, without a connection
export function hasInternalFlow(type: ResourceType) {
    return RESOURCE_TYPES[type].internalFlows.length > 0;
}

export function getDisplay(resource: Pick<Resource, 'type'>) {
    return RESOURCE_TYPES[resource.type].display;
}

// <-- Showing a resource -->

export const FILE_TYPES: { fileType: FileType, label: string, icon: string }[] = [
    { fileType: 'excel', label: 'Excel', icon: 'pi pi-file-excel' },
    { fileType: 'csv', label: 'CSV', icon: 'pi pi-file' },
    { fileType: 'word', label: 'Word', icon: 'pi pi-file-word' },
    { fileType: 'pdf', label: 'PDF', icon: 'pi pi-file-pdf' },
    { fileType: 'other', label: 'Other', icon: 'pi pi-file' }
];

export function getFileTypeInfo(fileType: FileType | undefined) {
    return FILE_TYPES.find(option => option.fileType === fileType) ?? FILE_TYPES[FILE_TYPES.length - 1]!;
}

// SQL and NoSQL are for a database of which the exact engine is not known
export const DATABASE_ENGINES: { label: string, engines: string[] }[] = [
    { label: 'Relational', engines: ['PostgreSQL', 'MySQL', 'MariaDB', 'SQL Server', 'Oracle', 'SQLite', 'IBM Db2'] },
    { label: 'NoSQL', engines: ['MongoDB', 'Redis', 'Cassandra', 'DynamoDB', 'Cosmos DB', 'Elasticsearch', 'Neo4j'] },
    { label: 'Data warehouse', engines: ['Snowflake', 'BigQuery', 'Redshift'] },
    { label: 'General', engines: ['SQL', 'NoSQL'] }
];

// The icon of the type, or for a file the icon of its file type
export function getResourceIcon(resource: Pick<Resource, 'type' | 'fileType'>) {
    if (resource.type === 'file') return getFileTypeInfo(resource.fileType).icon;
    return RESOURCE_TYPES[resource.type].icon;
}
