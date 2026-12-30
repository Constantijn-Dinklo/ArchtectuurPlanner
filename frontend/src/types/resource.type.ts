// Keep DATA_ROLES and RESOURCE_TYPES equal to backend/src/types/resource.type.ts

export const RESOURCE_TYPE_NAMES = ['server', 'application', 'database', 'fileLocation', 'external', 'script', 'file', 'table', 'endpoint'] as const;
export type ResourceType = typeof RESOURCE_TYPE_NAMES[number];

// <-- Data sections: where a resource holds information -->

export type DataRole = 'input' | 'output' | 'contains' | 'provides' | 'receives' | 'uses';

interface DataRoleRule {
    sends: boolean;
    receives: boolean;
    // Roles in the same resource it receives from without a connection: an output from the input
    receivesInsideFrom?: readonly DataRole[];
    // Roles in the parent it receives from without a connection: an endpoint from the output of its application
    receivesFromParent?: readonly DataRole[];
    // Nothing is added or moved there by hand: what an external element receives
    onlyFlowsAdd?: boolean;
    // What arrives from several places shares one entry: a column written by two scripts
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

export const DATA_SECTION_NAMES = ['input', 'output', 'contains', 'provides', 'receives', 'uses'] as const;
export type DataSection = typeof DATA_SECTION_NAMES[number];

export interface DataSectionRef {
    resourceId: string;
    dataSection: DataSection;
}

export interface DataSectionRule {
    name: DataSection;
    role: DataRole;
    label: string;
    // Only holds fields, like the columns of a table: an object that is added becomes its fields
    onlyFields?: boolean;
}

// <-- Resource sections: where a resource holds other resources -->

export interface ChildRule {
    // A connection from outside ends at the parent: a table is reached through its database
    connectedThroughParent?: boolean;
}

export interface ResourceSectionRule {
    name: string;
    holds: Partial<Record<ResourceType, ChildRule>>;
    label: string;
    // Shown when it holds nothing yet
    empty: string;
}

// node: its own node. row: a row inside its parent, with its own arrows. table: a card in its database, without arrows
export type ResourceDisplay = 'node' | 'row' | 'table';

export interface ResourceTypeRule {
    label: string;
    icon: string;
    display: ResourceDisplay;
    // Can be on its own, without a parent
    standalone: boolean;
    dataSections: DataSectionRule[];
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

export interface Entry {
    entryId: string;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: string;
    // The entry of the object it is in, or null when it is loose
    parentEntryId: string | null;
}

// Information with the objects around it, from the outside in: Form, Address, street
export type InformationPath = { kind: Kind, informationId: string }[];

// The same rule as findByPath in the backend (resource.service)
export function findByPath(entries: Entry[], path: InformationPath): Entry[] {
    return path.reduce<Entry[] | undefined>((found, { kind, informationId }) => entries.filter(entry =>
        entry.kind === kind && entry.informationId === informationId && (!found || found.some(parent => parent.entryId === entry.parentEntryId))
    ), undefined) ?? [];
}

export interface InformationItem {
    key: string;
    kind: Kind;
    informationId: string;
    name: string;
    entries: Entry[];
    children: InformationItem[];
}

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
    // The resource it is inside of, or null when it is on its own
    parentId: string | null;
    // Only has the data sections of its type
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

export function getDataSectionNames(type: ResourceType): DataSection[] {
    return RESOURCE_TYPES[type].dataSections.map(dataSection => dataSection.name);
}

export function findDataSection(type: ResourceType, dataSection: DataSection): DataSectionRule | undefined {
    return RESOURCE_TYPES[type].dataSections.find(candidate => candidate.name === dataSection);
}

export function getDataSectionRule(type: ResourceType, dataSection: DataSection): DataRoleRule {
    const role = findDataSection(type, dataSection)?.role;
    return role ? DATA_ROLES[role] : { sends: false, receives: false };
}

export function isHolder(type: ResourceType) {
    return RESOURCE_TYPES[type].dataSections.length > 0;
}

export function getChildRules(parentType: ResourceType): [ResourceType, ChildRule][] {
    return RESOURCE_TYPES[parentType].resourceSections
        .flatMap(section => Object.entries(section.holds) as [ResourceType, ChildRule][]);
}

export function getChildRule(parentType: ResourceType, childType: ResourceType): ChildRule | undefined {
    return getChildRules(parentType).find(([type]) => type === childType)?.[1];
}

export function getParentTypes(type: ResourceType) {
    return RESOURCE_TYPE_NAMES.filter((parentType) => getChildRule(parentType, type));
}

export function getChildTypes(type: ResourceType) {
    return getChildRules(type).map(([childType]) => childType);
}

export function canArriveIn(type: ResourceType, dataSection: DataSection) {
    const rule = getDataSectionRule(type, dataSection);
    return rule.receives || !!rule.receivesInsideFrom?.length || !!rule.receivesFromParent?.length;
}

function isConnectable(type: ResourceType) {
    return getDataSectionNames(type).some(dataSection => {
        const rule = getDataSectionRule(type, dataSection);
        return rule.sends || rule.receives;
    });
}

export function isConnectionEndType(type: ResourceType) {
    const reachedThroughParent = getParentTypes(type).some((parentType) => getChildRule(parentType, type)?.connectedThroughParent);
    const reachesChildren = getChildRules(type).some(([, rule]) => rule.connectedThroughParent);
    return (isConnectable(type) && !reachedThroughParent) || reachesChildren;
}

export const CONNECTION_END_TYPES = RESOURCE_TYPE_NAMES.filter(isConnectionEndType);

export function getReceivingDataSection(type: ResourceType): DataSection | undefined {
    return getDataSectionNames(type).find(dataSection => getDataSectionRule(type, dataSection).receives);
}

export function getSendingDataSections(type: ResourceType): DataSection[] {
    return getDataSectionNames(type).filter(dataSection => getDataSectionRule(type, dataSection).sends);
}

export function getSendingDataSection(type: ResourceType): DataSection | undefined {
    return getSendingDataSections(type)[0];
}

export function isOnlyFields(type: ResourceType, dataSection: DataSection) {
    return !!findDataSection(type, dataSection)?.onlyFields;
}

export function receivesOnlyFields(type: ResourceType) {
    const dataSection = getReceivingDataSection(type);
    return !!dataSection && isOnlyFields(type, dataSection);
}

export function getInternalFlows(type: ResourceType): { from: DataSection, to: DataSection }[] {
    const sections = RESOURCE_TYPES[type].dataSections;
    return sections.flatMap(to => sections
        .filter(from => DATA_ROLES[to.role].receivesInsideFrom?.includes(from.role))
        .map(from => ({ from: from.name, to: to.name })));
}

export function getParentDataSections(parentType: ResourceType, childType: ResourceType, dataSection: DataSection): DataSection[] {
    const role = findDataSection(childType, dataSection)?.role;
    const fromRoles = role ? DATA_ROLES[role].receivesFromParent ?? [] : [];
    return RESOURCE_TYPES[parentType].dataSections.filter(section => fromRoles.includes(section.role)).map(section => section.name);
}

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

export const DATABASE_ENGINES: { label: string, engines: string[] }[] = [
    { label: 'Relational', engines: ['PostgreSQL', 'MySQL', 'MariaDB', 'SQL Server', 'Oracle', 'SQLite', 'IBM Db2'] },
    { label: 'NoSQL', engines: ['MongoDB', 'Redis', 'Cassandra', 'DynamoDB', 'Cosmos DB', 'Elasticsearch', 'Neo4j'] },
    { label: 'Data warehouse', engines: ['Snowflake', 'BigQuery', 'Redshift'] },
    { label: 'General', engines: ['SQL', 'NoSQL'] }
];

type IconResource = Pick<Resource, 'type' | 'fileType' | 'endpointType'>;
const OWN_ICONS: Partial<Record<ResourceType, (resource: IconResource) => string>> = {
    file: resource => getFileTypeInfo(resource.fileType).icon,
    endpoint: resource => getEndpointTypeInfo(resource.endpointType).icon
};

export function getResourceIcon(resource: IconResource) {
    return OWN_ICONS[resource.type]?.(resource) ?? RESOURCE_TYPES[resource.type].icon;
}
