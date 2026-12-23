import type { DataSection } from "./resource.type";


export type AddInformationFieldRequest =
    | {
          fieldName: string;
      }
    | {
          informationFieldId: string;
          // Where it comes from; without a data section the routes decide
          source: { resourceId: string, dataSection: DataSection };
          // The connection the information comes through; none inside one resource
          connectionId?: string | null;
      };



// The resource a piece of information originates from. Every InformationField and InformationObject has at most
// one source; it is never set automatically, and information without a source is shown with a warning.
// Its type is looked up from the resource
export interface InformationSource {
    resourceId: string;
}

// What can be picked as a source: the resource
export type SourceTarget = InformationSource;

// How a piece of information comes into being at its source
export type SourceMethod = 'input' | 'computed' | 'imported' | 'generated' | 'other';

export const SOURCE_METHODS: { method: SourceMethod, label: string }[] = [
    { method: 'input', label: 'Input' },
    { method: 'computed', label: 'Computed' },
    { method: 'imported', label: 'Imported' },
    { method: 'generated', label: 'Generated' },
    { method: 'other', label: 'Other' }
];

export interface InformationField {
    id: string;
    fieldName: string;
    source: InformationSource | null;
    sourceMethod: SourceMethod | null;
}
