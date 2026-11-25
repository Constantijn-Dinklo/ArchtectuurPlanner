// Everything in the landscape is a resource: a server, an application, a script in it, a database, a table in it, ...
// What each type of resource can do is set in RESOURCE_TYPES below, so the rest of the backend asks this table instead
// of checking types itself.

export const RESOURCE_TYPE_NAMES = ['server', 'application', 'database', 'fileLocation', 'external', 'script', 'file', 'table'] as const;
export type ResourceType = typeof RESOURCE_TYPE_NAMES[number];

// Where a resource holds information, and which way information can go from there: out of it (sends), into it
// (receives), or both. A table or file is written to and read from, so what it contains goes both ways.
// What happens when information stops coming in by hand:
// - removedWithLastRelation: an input goes when the last relation that brings it is removed. A table or file keeps
//   what was stored in it
// - followsRelations: what an external element receives is exactly what the relations to it bring (a black box), so
//   it is never changed by hand
interface SlotRule {
    sends: boolean;
    receives: boolean;
    removedWithLastRelation?: boolean;
    followsRelations?: boolean;
}

export const SLOTS = {
    input: { sends: false, receives: true, removedWithLastRelation: true },
    output: { sends: true, receives: false },
    contains: { sends: true, receives: true },
    provides: { sends: true, receives: false },
    receives: { sends: false, receives: true, followsRelations: true }
} as const satisfies Record<string, SlotRule>;

export function getSlotRule(slot: Slot): SlotRule {
    return SLOTS[slot];
}

export type Slot = keyof typeof SLOTS;
export const SLOT_NAMES = Object.keys(SLOTS) as Slot[];

// What a parent says about a type of resource inside it
export interface ChildRule {
    // A connection from outside the parent ends at the parent, not at the child: you connect to a database or file
    // location once, with its connection string, path or login. From inside the parent the child is connected directly
    connectedThroughParent?: boolean;
}

export interface ResourceTypeRule {
    // For the user, e.g. "File location"
    label: string;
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
        standalone: true,
        slots: [],
        internalFlows: [],
        children: { application: {}, database: {}, fileLocation: {} }
    },
    application: {
        label: 'Application',
        standalone: true,
        slots: ['input', 'output'],
        internalFlows: [{ from: 'input', to: 'output' }],
        children: { script: {} }
    },
    database: {
        label: 'Database',
        standalone: true,
        slots: [],
        internalFlows: [],
        children: { table: { connectedThroughParent: true } }
    },
    fileLocation: {
        label: 'File location',
        standalone: true,
        slots: [],
        internalFlows: [],
        children: { file: { connectedThroughParent: true }, script: {} }
    },
    external: {
        label: 'External element',
        standalone: true,
        slots: ['provides', 'receives'],
        internalFlows: [],
        children: {}
    },
    script: {
        label: 'Script',
        standalone: false,
        slots: ['input', 'output'],
        internalFlows: [{ from: 'input', to: 'output' }],
        children: {}
    },
    file: {
        label: 'File',
        standalone: false,
        slots: ['contains'],
        internalFlows: [],
        children: {}
    },
    table: {
        label: 'Table',
        standalone: false,
        slots: ['contains'],
        onlyFields: true,
        internalFlows: [],
        children: {}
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

export function getReceivingSlots(type: ResourceType): Slot[] {
    return RESOURCE_TYPES[type].slots.filter((slot) => SLOTS[slot].receives);
}

// The ways information can go into a slot of a resource: between two resources out of a slot that sends of the source
// into a slot that receives of the target; inside one resource only along one of its internal flows (from its input to
// its output). Every relation follows one of these
export function getRelationRoutes(sourceType: ResourceType, targetType: ResourceType, inside: boolean): { from: Slot, to: Slot }[] {
    if(inside) return RESOURCE_TYPES[sourceType].internalFlows;
    return getSendingSlots(sourceType).flatMap((from) => getReceivingSlots(targetType).map((to) => ({ from, to })));
}

// Whether information can go from one slot to another inside a resource of this type, without a connection
export function hasInternalFlow(type: ResourceType) {
    return RESOURCE_TYPES[type].internalFlows.length > 0;
}
