// Everything in the landscape is a resource: a server, an application, a script in it, a database, a table in it, ...
// What each type of resource can do is set in RESOURCE_TYPES below, so the rest of the app asks this table instead of
// checking types itself. The same table as the backend (backend/src/types/resource.type.ts), plus how a type is shown

export const RESOURCE_TYPE_NAMES = ['server', 'application', 'database', 'fileLocation', 'external', 'script', 'file', 'table', 'endpoint'] as const;
export type ResourceType = typeof RESOURCE_TYPE_NAMES[number];

// <-- Data sections: where a resource holds information -->

// What a data section allows follows from its role: which way information can go from there, out of it (sends), into
// it (receives), or both. A table or file is written to and read from, so what it contains goes both ways
export type DataRole = 'input' | 'output' | 'contains' | 'provides' | 'receives' | 'uses';

interface DataRoleRule {
    sends: boolean;
    receives: boolean;
    // The roles of the same resource it receives from without a connection: an output forwards what comes into the input
    receivesInsideFrom?: readonly DataRole[];
    // The roles of its parent it receives from without a connection: a child that is part of its parent is connected
    // to it by being inside it (an endpoint uses what its application outputs)
    receivesFromParent?: readonly DataRole[];
    // Nothing is added or moved there by hand. Only a flow puts something in what an external element receives. It stays
    // there when the flow goes, as it does everywhere, and can be removed by hand
    onlyFlowsAdd?: boolean;
    // Information that arrives from several places is stored once (one column of a table, written by two scripts).
    // Elsewhere every flow that arrives has an entry of its own
    oneEntryPerInformation?: boolean;
}

export const DATA_ROLES: Record<DataRole, DataRoleRule> = {
    input: { sends: false, receives: true },
    output: { sends: true, receives: false, receivesInsideFrom: ['input'] },
    contains: { sends: true, receives: true, oneEntryPerInformation: true },
    provides: { sends: true, receives: false },
    receives: { sends: false, receives: true, onlyFlowsAdd: true },
    uses: { sends: false, receives: false, receivesFromParent: ['output'] }
};

// A data section is known by its resource and its name: { resourceId, dataSection }. Its information is stored in the
// resource, under information.<name>. These are all the names a type can give its data sections
export const DATA_SECTION_NAMES = ['input', 'output', 'contains', 'provides', 'receives', 'uses'] as const;
export type DataSection = typeof DATA_SECTION_NAMES[number];

// A data section of a resource
export interface DataSectionRef {
    resourceId: string;
    dataSection: DataSection;
}

export interface DataSectionRule {
    name: DataSection;
    role: DataRole;
    // For the user, e.g. "Columns" for what a table contains
    label: string;
    // It only holds fields (the columns of a table): an object that goes into it gives a field for each of its fields
    onlyFields?: boolean;
}

// <-- Resource sections: where a resource holds other resources -->

// What a resource section says about a type of resource inside it
export interface ChildRule {
    // A connection from outside the parent ends at the parent, not at the child: you connect to a database or file
    // location once. From inside the parent the child is connected directly
    connectedThroughParent?: boolean;
}

// A resource section (also called a resource container) holds resources of the types it lists. Only the parentId of
// a child is stored: the section it is in follows from its type
export interface ResourceSectionRule {
    name: string;
    holds: Partial<Record<ResourceType, ChildRule>>;
    // For the user, e.g. "Components"
    label: string;
    // Shown when it holds nothing yet
    empty: string;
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
    // Where it holds information; no data sections means it holds no information itself
    dataSections: DataSectionRule[];
    // Where it holds other resources
    resourceSections: ResourceSectionRule[];
}

const INPUT: DataSectionRule = { name: 'input', role: 'input', label: 'Input' };
const OUTPUT: DataSectionRule = { name: 'output', role: 'output', label: 'Output' };

export const RESOURCE_TYPES: Record<ResourceType, ResourceTypeRule> = {
    server: {
        label: 'Server',
        icon: 'pi pi-server',
        display: 'node',
        standalone: true,
        dataSections: [],
        resourceSections: [{
            name: 'resources', label: 'Resources', empty: 'Nothing runs on this server yet',
            holds: { application: {}, database: {}, fileLocation: {} }
        }]
    },
    application: {
        label: 'Application',
        icon: 'pi pi-desktop',
        display: 'node',
        standalone: true,
        dataSections: [INPUT, OUTPUT],
        resourceSections: [
            {
                name: 'components', label: 'Components', empty: 'No scripts yet. Add the scripts that run in this application.',
                holds: { script: {} }
            },
            {
                name: 'endpoints', label: 'Endpoints', empty: 'No endpoints yet. Add the dashboards, maps, downloads, ... where people use its information.',
                holds: { endpoint: {} }
            }
        ]
    },
    database: {
        label: 'Database',
        icon: 'pi pi-database',
        display: 'node',
        standalone: true,
        dataSections: [],
        resourceSections: [{
            name: 'tables', label: 'Tables', empty: 'No tables',
            holds: { table: { connectedThroughParent: true } }
        }]
    },
    fileLocation: {
        label: 'File location',
        icon: 'pi pi-folder',
        display: 'node',
        standalone: true,
        dataSections: [],
        // A script stored here is a file as well
        resourceSections: [{
            name: 'files', label: 'Files', empty: 'No files yet. Add the scripts and other files stored here.',
            holds: { file: { connectedThroughParent: true }, script: {} }
        }]
    },
    external: {
        label: 'External element',
        icon: 'pi pi-globe',
        display: 'node',
        standalone: true,
        dataSections: [
            { name: 'provides', role: 'provides', label: 'Provides' },
            { name: 'receives', role: 'receives', label: 'Receives' }
        ],
        resourceSections: []
    },
    script: {
        label: 'Script',
        icon: 'pi pi-code',
        display: 'row',
        standalone: false,
        dataSections: [INPUT, OUTPUT],
        resourceSections: []
    },
    file: {
        label: 'File',
        icon: 'pi pi-file',
        display: 'row',
        standalone: false,
        dataSections: [{ name: 'contains', role: 'contains', label: 'Contains' }],
        resourceSections: []
    },
    table: {
        label: 'Table',
        icon: 'pi pi-table',
        display: 'table',
        standalone: false,
        dataSections: [{ name: 'contains', role: 'contains', label: 'Columns', onlyFields: true }],
        resourceSections: []
    },
    // Where people use the information of its application: a dashboard, a map, a download, ...
    endpoint: {
        label: 'Endpoint',
        icon: 'pi pi-flag',
        display: 'row',
        standalone: false,
        dataSections: [{ name: 'uses', role: 'uses', label: 'Uses' }],
        resourceSections: []
    }
};

// <-- A resource -->

// One field or object in a data section, or in what an api carries. The same information can be in a data section more than once, each time as an
// entry of its own: flows go from entry to entry
export interface Entry {
    entryId: string;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: string;
    // The entry of the object it is in, in the same data section; null when it is loose
    parentEntryId: string | null;
}

// Information in the objects around it, from the outside in: name in Address in Form
export type InformationPath = { kind: Kind, informationId: string }[];

// The entries of the information at the end of the path. The first on the path can be anywhere, in an object as well;
// each next one is directly in the one before it. The same rule as the backend (resource.service)
export function findByPath(entries: Entry[], path: InformationPath): Entry[] {
    return path.reduce<Entry[] | undefined>((found, { kind, informationId }) => entries.filter(entry =>
        entry.kind === kind && entry.informationId === informationId && (!found || found.some(parent => parent.entryId === entry.parentEntryId))
    ), undefined) ?? [];
}

// Information in a data section as the canvas shows it: what is there more than once in the same place is one item
export interface InformationItem {
    key: string;
    kind: Kind;
    informationId: string;
    name: string;
    entries: Entry[];
    // What is in the object here
    children: InformationItem[];
}

// What is in a data section, loose or in an object, however often it is there
export interface DataSectionInformation {
    fieldIds: string[];
    objectIds: string[];
}

export type ApplicationHosting = 'unknown' | 'saas' | 'onPremise';
export type ExternalKind = 'unknown' | 'system' | 'database' | 'file' | 'organisation';
export type FileType = 'excel' | 'csv' | 'word' | 'pdf' | 'other';
export type EndpointType = 'dashboard' | 'map' | 'download' | 'report' | 'screen' | 'other';

export interface Resource {
    id: string;
    type: ResourceType;
    name: string;
    description: string;
    // The resource it is inside of; null when it is on its own
    parentId: string | null;
    // Only the data sections of its type are there
    information: Partial<Record<DataSection, Entry[]>>;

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
    // Endpoint
    endpointType?: EndpointType;
}

export type Kind = 'field' | 'object';

// <-- Questions answered from the table -->

export function getTypeLabel(type: ResourceType) {
    return RESOURCE_TYPES[type].label;
}

export function isResourceType(value: unknown): value is ResourceType {
    return RESOURCE_TYPE_NAMES.includes(value as ResourceType);
}

// The names of the data sections of a type, in their order
export function getDataSectionNames(type: ResourceType): DataSection[] {
    return RESOURCE_TYPES[type].dataSections.map(dataSection => dataSection.name);
}

export function findDataSection(type: ResourceType, dataSection: DataSection): DataSectionRule | undefined {
    return RESOURCE_TYPES[type].dataSections.find(candidate => candidate.name === dataSection);
}

// What a data section of a type allows, from its role
export function getDataSectionRule(type: ResourceType, dataSection: DataSection): DataRoleRule {
    const role = findDataSection(type, dataSection)?.role;
    return role ? DATA_ROLES[role] : { sends: false, receives: false };
}

// A holder holds information: only holders are the ends of flows
export function isHolder(type: ResourceType) {
    return RESOURCE_TYPES[type].dataSections.length > 0;
}

// The types a resource of this type can hold, each with what its section says about it
export function getChildRules(parentType: ResourceType): [ResourceType, ChildRule][] {
    return RESOURCE_TYPES[parentType].resourceSections
        .flatMap(section => Object.entries(section.holds) as [ResourceType, ChildRule][]);
}

export function getChildRule(parentType: ResourceType, childType: ResourceType): ChildRule | undefined {
    return getChildRules(parentType).find(([type]) => type === childType)?.[1];
}

// The types a resource of this type can be inside of
export function getParentTypes(type: ResourceType) {
    return RESOURCE_TYPE_NAMES.filter((parentType) => getChildRule(parentType, type));
}

// The types a resource of this type can hold
export function getChildTypes(type: ResourceType) {
    return getChildRules(type).map(([childType]) => childType);
}

// Whether a flow can end in the data section: from another resource, from inside the resource or from its parent
export function canArriveIn(type: ResourceType, dataSection: DataSection) {
    const rule = getDataSectionRule(type, dataSection);
    return rule.receives || !!rule.receivesInsideFrom?.length || !!rule.receivesFromParent?.length;
}

// Whether information can go between a resource of this type and another one through a connection: one of its data
// sections sends or receives. An endpoint only gets information from its parent, so it is never connected
function isConnectable(type: ResourceType) {
    return getDataSectionNames(type).some(dataSection => {
        const rule = getDataSectionRule(type, dataSection);
        return rule.sends || rule.receives;
    });
}

// Whether a connection can end at a resource of this type: a holder that can be connected and is not reached through
// its parent, or a parent through which holders are reached (a database, a file location). A server is never an end
export function isConnectionEndType(type: ResourceType) {
    const reachedThroughParent = getParentTypes(type).some((parentType) => getChildRule(parentType, type)?.connectedThroughParent);
    const reachesChildren = getChildRules(type).some(([, rule]) => rule.connectedThroughParent);
    return (isConnectable(type) && !reachedThroughParent) || reachesChildren;
}

export const CONNECTION_END_TYPES = RESOURCE_TYPE_NAMES.filter(isConnectionEndType);

// Where information goes in a resource that receives it, and where it comes from in a resource that sends it
export function getReceivingDataSection(type: ResourceType): DataSection | undefined {
    return getDataSectionNames(type).find(dataSection => getDataSectionRule(type, dataSection).receives);
}

export function getSendingDataSections(type: ResourceType): DataSection[] {
    return getDataSectionNames(type).filter(dataSection => getDataSectionRule(type, dataSection).sends);
}

// The data section information leaves a resource of this type from, when it goes to another resource
export function getSendingDataSection(type: ResourceType): DataSection | undefined {
    return getSendingDataSections(type)[0];
}

// A data section that only holds fields (the columns of a table): an object that goes into it gives a field for each
// of its fields
export function isOnlyFields(type: ResourceType, dataSection: DataSection) {
    return !!findDataSection(type, dataSection)?.onlyFields;
}

// Whether what is sent to a resource of this type is stored as fields only
export function receivesOnlyFields(type: ResourceType) {
    const dataSection = getReceivingDataSection(type);
    return !!dataSection && isOnlyFields(type, dataSection);
}

// The ways information goes from one data section to another inside a resource of this type, without a connection:
// into each data section from the data sections whose role it receives from inside (from the input to the output)
export function getInternalFlows(type: ResourceType): { from: DataSection, to: DataSection }[] {
    const sections = RESOURCE_TYPES[type].dataSections;
    return sections.flatMap(to => sections
        .filter(from => DATA_ROLES[to.role].receivesInsideFrom?.includes(from.role))
        .map(from => ({ from: from.name, to: to.name })));
}

// The data sections of the parent that a data section of a child receives from without a connection: what an
// endpoint can use from its application
export function getParentDataSections(parentType: ResourceType, childType: ResourceType, dataSection: DataSection): DataSection[] {
    const role = findDataSection(childType, dataSection)?.role;
    const fromRoles = role ? DATA_ROLES[role].receivesFromParent ?? [] : [];
    return RESOURCE_TYPES[parentType].dataSections.filter(section => fromRoles.includes(section.role)).map(section => section.name);
}

// Whether information can go from one data section to another inside a resource of this type, without a connection
export function hasInternalFlow(type: ResourceType) {
    return getInternalFlows(type).length > 0;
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

export const ENDPOINT_TYPES: { endpointType: EndpointType, label: string, icon: string }[] = [
    { endpointType: 'dashboard', label: 'Dashboard', icon: 'pi pi-chart-bar' },
    { endpointType: 'map', label: 'Map', icon: 'pi pi-map' },
    { endpointType: 'download', label: 'Download', icon: 'pi pi-download' },
    { endpointType: 'report', label: 'Report', icon: 'pi pi-file' },
    { endpointType: 'screen', label: 'Screen', icon: 'pi pi-desktop' },
    { endpointType: 'other', label: 'Other', icon: 'pi pi-flag' }
];

export function getEndpointTypeInfo(endpointType: EndpointType | undefined) {
    return ENDPOINT_TYPES.find(option => option.endpointType === endpointType) ?? ENDPOINT_TYPES[ENDPOINT_TYPES.length - 1]!;
}

// SQL and NoSQL are for a database of which the exact engine is not known
export const DATABASE_ENGINES: { label: string, engines: string[] }[] = [
    { label: 'Relational', engines: ['PostgreSQL', 'MySQL', 'MariaDB', 'SQL Server', 'Oracle', 'SQLite', 'IBM Db2'] },
    { label: 'NoSQL', engines: ['MongoDB', 'Redis', 'Cassandra', 'DynamoDB', 'Cosmos DB', 'Elasticsearch', 'Neo4j'] },
    { label: 'Data warehouse', engines: ['Snowflake', 'BigQuery', 'Redshift'] },
    { label: 'General', engines: ['SQL', 'NoSQL'] }
];

// The types whose icon follows a field of their own: the kind of file, the kind of endpoint
type IconResource = Pick<Resource, 'type' | 'fileType' | 'endpointType'>;
const OWN_ICONS: Partial<Record<ResourceType, (resource: IconResource) => string>> = {
    file: resource => getFileTypeInfo(resource.fileType).icon,
    endpoint: resource => getEndpointTypeInfo(resource.endpointType).icon
};

// The icon of the type, or of the kind of file or endpoint
export function getResourceIcon(resource: IconResource) {
    return OWN_ICONS[resource.type]?.(resource) ?? RESOURCE_TYPES[resource.type].icon;
}
