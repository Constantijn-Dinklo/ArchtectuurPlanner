import type { InformationSource, SourceMethod } from "./informationField.type";
import type { DataSectionRef, Kind } from "./resource.type";

export type AddInformationObjectRequest =
    | {
          objectName: string;
      }
    | {
          informationObjectId: string;
          sourceInformationSection: DataSectionRef;
          connectionId?: string | null;
      };

export interface InformationObject {
    id: string;
    objectName: string;
    // The definition: everything the object has been given at any place
    children: { kind: Kind, id: string }[];
    source: InformationSource | null;
    sourceMethod: SourceMethod | null;
}
