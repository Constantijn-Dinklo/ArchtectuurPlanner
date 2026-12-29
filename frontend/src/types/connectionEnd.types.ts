import type { ConnectionKind } from "./connection.types";
import type { TreeItem } from "./informationTree.types";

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

// The information is what is read from this end or written to it: a row per piece of information that goes, with its
// flows as data, and in an object what goes along in it
export interface ConnectionEnd extends ConnectionEndTarget {
    // Stays the same when other ends come or go
    key: string;
    items: TreeItem<string[]>[];
}

// Information that can be picked in a dropdown
export interface InformationOption {
    id: string;
    label: string;
    disabled?: boolean;
}

// Information to add: an existing field or object, or a new one with this name
export type InformationFieldToAdd = { fieldName: string } | { informationFieldId: string, sourceEntryId?: string };
export type InformationObjectToAdd = { objectName: string } | { informationObjectId: string, sourceEntryId?: string };
