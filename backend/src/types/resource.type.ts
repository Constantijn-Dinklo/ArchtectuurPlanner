export const RESOURCE_TYPE_NAMES = ['server', 'application', 'database', 'fileLocation', 'external', 'script', 'file', 'table', 'endpoint'] as const;
export type ResourceType = typeof RESOURCE_TYPE_NAMES[number];

// <-- Data sections: where a resource holds information -->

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

export type DataRole = 'input' | 'output' | 'contains' | 'provides' | 'receives' | 'uses';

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
}

export interface ResourceTypeRule {
    label: string;
    // Can be on its own, without a parent
    standalone: boolean;
    dataSections: DataSectionRule[];
    resourceSections: ResourceSectionRule[];
}

// Keep equal to frontend/src/types/resource.type.ts, also DATA_ROLES
export const RESOURCE_TYPES: Record<ResourceType, ResourceTypeRule> = {
    server: {
        label: 'Server',
        standalone: true,
        dataSections: [],
        resourceSections: [{ name: 'resources', holds: { application: {}, database: {}, fileLocation: {} } }]
    },
    application: {
        label: 'Application',
        standalone: true,
        dataSections: [{ name: 'input', role: 'input' }, { name: 'output', role: 'output' }],
        resourceSections: [
            { name: 'components', holds: { script: {} } },
            { name: 'endpoints', holds: { endpoint: {} } }
        ]
    },
    database: {
        label: 'Database',
        standalone: true,
        dataSections: [],
        resourceSections: [{ name: 'tables', holds: { table: { connectedThroughParent: true } } }]
    },
    fileLocation: {
        label: 'File location',
        standalone: true,
        dataSections: [],
        resourceSections: [{ name: 'files', holds: { file: { connectedThroughParent: true }, script: {} } }]
    },
    external: {
        label: 'External element',
        standalone: true,
        dataSections: [{ name: 'provides', role: 'provides' }, { name: 'receives', role: 'receives' }],
        resourceSections: []
    },
    script: {
        label: 'Script',
        standalone: false,
        dataSections: [{ name: 'input', role: 'input' }, { name: 'output', role: 'output' }],
        resourceSections: []
    },
    file: {
        label: 'File',
        standalone: false,
        dataSections: [{ name: 'contains', role: 'contains' }],
        resourceSections: []
    },
    table: {
        label: 'Table',
        standalone: false,
        dataSections: [{ name: 'contains', role: 'contains', onlyFields: true }],
        resourceSections: []
    },
    endpoint: {
        label: 'Endpoint',
        standalone: false,
        dataSections: [{ name: 'uses', role: 'uses' }],
        resourceSections: []
    }
};

// <-- Questions answered from the table -->

export function describeType(type: ResourceType, startOfSentence = false) {
    const label = RESOURCE_TYPES[type].label.toLowerCase();
    const text = `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`;
    return startOfSentence ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function isResourceType(value: unknown): value is ResourceType {
    return RESOURCE_TYPE_NAMES.includes(value as ResourceType);
}

export function getDataSectionNames(type: ResourceType): DataSection[] {
    return RESOURCE_TYPES[type].dataSections.map((dataSection) => dataSection.name);
}

export function hasDataSection(type: ResourceType, dataSection: DataSection) {
    return getDataSectionNames(type).includes(dataSection);
}

export function getDataSectionRule(type: ResourceType, dataSection: DataSection): DataRoleRule {
    const role = RESOURCE_TYPES[type].dataSections.find((candidate) => candidate.name === dataSection)?.role;
    return role ? DATA_ROLES[role] : { sends: false, receives: false };
}

export function isHolder(type: ResourceType) {
    return RESOURCE_TYPES[type].dataSections.length > 0;
}

export function getChildRules(parentType: ResourceType): [ResourceType, ChildRule][] {
    return RESOURCE_TYPES[parentType].resourceSections
        .flatMap((section) => Object.entries(section.holds) as [ResourceType, ChildRule][]);
}

export function getChildRule(parentType: ResourceType, childType: ResourceType): ChildRule | undefined {
    return getChildRules(parentType).find(([type]) => type === childType)?.[1];
}

export function getParentTypes(type: ResourceType) {
    return RESOURCE_TYPE_NAMES.filter((parentType) => getChildRule(parentType, type));
}

function isConnectable(type: ResourceType) {
    return getDataSectionNames(type).some((dataSection) => {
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

export function getSendingDataSections(type: ResourceType): DataSection[] {
    return getDataSectionNames(type).filter((dataSection) => getDataSectionRule(type, dataSection).sends);
}

export function getReceivingDataSections(type: ResourceType): DataSection[] {
    return getDataSectionNames(type).filter((dataSection) => getDataSectionRule(type, dataSection).receives);
}

export function isOnlyFields(type: ResourceType, dataSection: DataSection) {
    return !!RESOURCE_TYPES[type].dataSections.find((candidate) => candidate.name === dataSection)?.onlyFields;
}

export function getInternalFlows(type: ResourceType): { from: DataSection, to: DataSection }[] {
    const sections = RESOURCE_TYPES[type].dataSections;
    return sections.flatMap((to) => sections
        .filter((from) => DATA_ROLES[to.role].receivesInsideFrom?.includes(from.role))
        .map((from) => ({ from: from.name, to: to.name })));
}

// inside: from the input to the output of one resource. fromParent: from an application to its endpoint
export type FlowPath = 'inside' | 'fromParent' | 'connection';

function getRole(type: ResourceType, dataSection: DataSection) {
    return RESOURCE_TYPES[type].dataSections.find((candidate) => candidate.name === dataSection)?.role;
}

export function receivesFromParent(parentType: ResourceType, from: DataSection, childType: ResourceType, to: DataSection) {
    const fromRole = getRole(parentType, from);
    const toRole = getRole(childType, to);
    return !!fromRole && !!toRole && !!DATA_ROLES[toRole].receivesFromParent?.includes(fromRole);
}

export function canFlow(sourceType: ResourceType, from: DataSection, targetType: ResourceType, to: DataSection, path: FlowPath) {
    if(path === 'inside') return getInternalFlows(sourceType).some((route) => route.from === from && route.to === to);
    if(path === 'fromParent') return receivesFromParent(sourceType, from, targetType, to);
    return hasDataSection(sourceType, from) && getDataSectionRule(sourceType, from).sends
        && hasDataSection(targetType, to) && getDataSectionRule(targetType, to).receives;
}

export function hasInternalFlow(type: ResourceType) {
    return getInternalFlows(type).length > 0;
}
