// Everything in the landscape is a resource: a server, an application, a script in it, a database, a table in it, ...
// What each type of resource can do is set in RESOURCE_TYPES below, so the rest of the backend asks this table instead
// of checking types itself.

export const RESOURCE_TYPE_NAMES = ['server', 'application', 'database', 'fileLocation', 'external', 'script', 'file', 'table', 'endpoint'] as const;
export type ResourceType = typeof RESOURCE_TYPE_NAMES[number];

// <-- Data sections: where a resource holds information -->

// What a data section allows follows from its role: which way information can go from there, out of it (sends), into
// it (receives), or both. A table or file is written to and read from, so what it contains goes both ways.
// - receivesInsideFrom: the roles of the same resource it receives from without a connection (an output forwards what
//   comes into the input)
// - receivesFromParent: the roles of its parent it receives from without a connection: a child that is part of its
//   parent is connected to it by being inside it (an endpoint uses what its application outputs)
// What happens when information stops coming in by hand:
// - removedWithLastFlow: an input goes when the last flow that brings it is removed. A table or file keeps
//   what was stored in it
// - followsFlows: what an external element receives is exactly what the flows to it bring (a black box), so
//   it is never changed by hand
interface DataRoleRule {
    sends: boolean;
    receives: boolean;
    receivesInsideFrom?: readonly DataRole[];
    receivesFromParent?: readonly DataRole[];
    removedWithLastFlow?: boolean;
    followsFlows?: boolean;
}

export type DataRole = 'input' | 'output' | 'contains' | 'provides' | 'receives' | 'uses';

export const DATA_ROLES: Record<DataRole, DataRoleRule> = {
    input: { sends: false, receives: true, removedWithLastFlow: true },
    output: { sends: true, receives: false, receivesInsideFrom: ['input'] },
    contains: { sends: true, receives: true },
    provides: { sends: true, receives: false },
    receives: { sends: false, receives: true, followsFlows: true },
    uses: { sends: false, receives: false, receivesFromParent: ['output'], removedWithLastFlow: true }
};

// A data section is known by its resource and its name: { resourceId, dataSection }. Its information is stored in the
// resource, under information.<name>. These are all the names a type can give its data sections
export const DATA_SECTION_NAMES = ['input', 'output', 'contains', 'provides', 'receives', 'uses'] as const;
export type DataSection = typeof DATA_SECTION_NAMES[number];

export interface DataSectionRule {
    name: DataSection;
    role: DataRole;
    // It only holds fields (the columns of a table): an object that goes into it gives a field for each of its fields
    onlyFields?: boolean;
}

// <-- Resource sections: where a resource holds other resources -->

// What a resource section says about a type of resource inside it
export interface ChildRule {
    // A connection from outside the parent ends at the parent, not at the child: you connect to a database or file
    // location once, with its connection string, path or login. From inside the parent the child is connected directly
    connectedThroughParent?: boolean;
}

// A resource section (also called a resource container) holds resources of the types it lists. Only the parentId of
// a child is stored: the section it is in follows from its type
export interface ResourceSectionRule {
    name: string;
    holds: Partial<Record<ResourceType, ChildRule>>;
}

export interface ResourceTypeRule {
    // For the user, e.g. "File location"
    label: string;
    // Whether it can be on its own, without a parent
    standalone: boolean;
    // Where it holds information; no data sections means it holds no information itself
    dataSections: DataSectionRule[];
    // Where it holds other resources
    resourceSections: ResourceSectionRule[];
}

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
    // Where people use the information of its application: a dashboard, a map, a download, ...
    endpoint: {
        label: 'Endpoint',
        standalone: false,
        dataSections: [{ name: 'uses', role: 'uses' }],
        resourceSections: []
    }
};

// <-- Questions answered from the table -->

// For messages: "an application", or "An application" at the start of a sentence
export function describeType(type: ResourceType, startOfSentence = false) {
    const label = RESOURCE_TYPES[type].label.toLowerCase();
    const text = `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`;
    return startOfSentence ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function isResourceType(value: unknown): value is ResourceType {
    return RESOURCE_TYPE_NAMES.includes(value as ResourceType);
}

// The names of the data sections of a type, in their order
export function getDataSectionNames(type: ResourceType): DataSection[] {
    return RESOURCE_TYPES[type].dataSections.map((dataSection) => dataSection.name);
}

export function hasDataSection(type: ResourceType, dataSection: DataSection) {
    return getDataSectionNames(type).includes(dataSection);
}

// What a data section of a type allows, from its role
export function getDataSectionRule(type: ResourceType, dataSection: DataSection): DataRoleRule {
    const role = RESOURCE_TYPES[type].dataSections.find((candidate) => candidate.name === dataSection)?.role;
    return role ? DATA_ROLES[role] : { sends: false, receives: false };
}

// A holder holds information: only holders are the ends of flows
export function isHolder(type: ResourceType) {
    return RESOURCE_TYPES[type].dataSections.length > 0;
}

// The types a resource of this type can hold, each with what its section says about it
export function getChildRules(parentType: ResourceType): [ResourceType, ChildRule][] {
    return RESOURCE_TYPES[parentType].resourceSections
        .flatMap((section) => Object.entries(section.holds) as [ResourceType, ChildRule][]);
}

export function getChildRule(parentType: ResourceType, childType: ResourceType): ChildRule | undefined {
    return getChildRules(parentType).find(([type]) => type === childType)?.[1];
}

// The types a resource of this type can be inside of
export function getParentTypes(type: ResourceType) {
    return RESOURCE_TYPE_NAMES.filter((parentType) => getChildRule(parentType, type));
}

// Whether information can go between a resource of this type and another one through a connection: one of its data
// sections sends or receives. An endpoint only gets information from its parent, so it is never connected
function isConnectable(type: ResourceType) {
    return getDataSectionNames(type).some((dataSection) => {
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
    return getReceivingDataSections(type)[0];
}

export function getSendingDataSections(type: ResourceType): DataSection[] {
    return getDataSectionNames(type).filter((dataSection) => getDataSectionRule(type, dataSection).sends);
}

export function getReceivingDataSections(type: ResourceType): DataSection[] {
    return getDataSectionNames(type).filter((dataSection) => getDataSectionRule(type, dataSection).receives);
}

// A data section that only holds fields (the columns of a table): an object that goes into it gives a field for each
// of its fields
export function isOnlyFields(type: ResourceType, dataSection: DataSection) {
    return !!RESOURCE_TYPES[type].dataSections.find((candidate) => candidate.name === dataSection)?.onlyFields;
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
    return sections.flatMap((to) => sections
        .filter((from) => DATA_ROLES[to.role].receivesInsideFrom?.includes(from.role))
        .map((from) => ({ from: from.name, to: to.name })));
}

// How a flow goes between its two ends:
// - inside: inside one resource, along one of its internal flows (from its input to its output)
// - fromParent: from the parent into a child that receives from it without a connection (an endpoint)
// - connection: between two resources, through a connection
export type FlowPath = 'inside' | 'fromParent' | 'connection';

function getRole(type: ResourceType, dataSection: DataSection) {
    return RESOURCE_TYPES[type].dataSections.find((candidate) => candidate.name === dataSection)?.role;
}

// Whether the data section of a child receives from that data section of its parent, without a connection
export function receivesFromParent(parentType: ResourceType, from: DataSection, childType: ResourceType, to: DataSection) {
    const fromRole = getRole(parentType, from);
    const toRole = getRole(childType, to);
    return !!fromRole && !!toRole && !!DATA_ROLES[toRole].receivesFromParent?.includes(fromRole);
}

// Whether information can go from this data section into that one along this path. Every flow follows this
export function canFlow(sourceType: ResourceType, from: DataSection, targetType: ResourceType, to: DataSection, path: FlowPath) {
    if(path === 'inside') return getInternalFlows(sourceType).some((route) => route.from === from && route.to === to);
    if(path === 'fromParent') return receivesFromParent(sourceType, from, targetType, to);
    return hasDataSection(sourceType, from) && getDataSectionRule(sourceType, from).sends
        && hasDataSection(targetType, to) && getDataSectionRule(targetType, to).receives;
}

// Whether information can go from one data section to another inside a resource of this type, without a connection
export function hasInternalFlow(type: ResourceType) {
    return getInternalFlows(type).length > 0;
}
