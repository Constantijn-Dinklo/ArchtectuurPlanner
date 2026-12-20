import type { ConnectionKind } from "./connection.types";

// One place something is connected to: a part (a resource, or a table, file or script), or an api of an application
// or external element. A connection to a database or file location has one end per known table or file, and only an
// end of the resource itself while none is known. The same goes for reading from an application or external element,
// per api
export interface ConnectionEndTarget {
    // The part: a resource, or a table, file or script
    resourceId: string;
    apiId?: string | null;
    // Between two resources: the connection the information goes through, or for a new one, how it goes
    connectionId?: string | null;
    connectionKind?: ConnectionKind;
}

// The information is what is read from this end or written to it
export interface ConnectionEnd extends ConnectionEndTarget {
    informationFieldIds: string[];
    informationObjectIds: string[];
    // Per object: the names of what goes along in it
    contents?: Map<string, string[]>;
}

// Information that can be picked in an InformationEditor
export interface InformationOption {
    id: string;
    label: string;
    // The entry it comes from, when it is picked out of a data section
    entryId?: string;
    // Whether it is already there; without it, information that is there already cannot be picked again
    disabled?: boolean;
}

// Information to add: an existing field or object, or a new one with this name
export type InformationFieldToAdd = { fieldName: string } | { informationFieldId: string, sourceEntryId?: string };
export type InformationObjectToAdd = { objectName: string } | { informationObjectId: string, sourceEntryId?: string };
