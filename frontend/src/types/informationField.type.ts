import type { DataSectionRef } from "./resource.type";


export type AddInformationFieldRequest =
    | {
          fieldName: string;
      }
    | {
          informationFieldId: string;
          sourceInformationSection: DataSectionRef;
          connectionId?: string | null;
      };



export interface InformationSource {
    // Where the information originates, not where a flow starts
    resourceId: string;
}

export type SourceTarget = InformationSource;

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
