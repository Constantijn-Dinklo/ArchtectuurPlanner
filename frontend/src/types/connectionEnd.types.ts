import type { ConnectionKind } from "./connection.types";
import type { TreeItem } from "./informationTree.types";

export interface ConnectionEndTarget {
    // The connected resource, or the table or file in it
    resourceId: string;
    apiId?: string | null;
    connectionId?: string | null;
    connectionKind?: ConnectionKind;
}

export interface ConnectionEnd extends ConnectionEndTarget {
    // Stays the same when other ends come or go
    key: string;
    items: TreeItem<string[]>[];
}

export interface InformationOption {
    id: string;
    label: string;
    disabled?: boolean;
}

export type InformationFieldToAdd = { fieldName: string } | { informationFieldId: string, sourceEntryId?: string };
export type InformationObjectToAdd = { objectName: string } | { informationObjectId: string, sourceEntryId?: string };
