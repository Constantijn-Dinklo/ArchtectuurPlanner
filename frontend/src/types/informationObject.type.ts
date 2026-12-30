import type { InformationSource, SourceMethod } from "./informationField.type";
import type { DataSectionRef, Kind } from "./resource.type";

export type AddInformationObjectRequest =
    | {
          objectName: string;
      }
    | {
          informationObjectId: string;
          // Where it comes from; without a data section the routes decide
          source: DataSectionRef;
          // The connection the information comes through; none inside one resource
          connectionId?: string | null;
      };

// The definition of an object. What is in it at one place are the entries in its entry there
export interface InformationObject {
    id: string;
    objectName: string;
    // Everything it has been given anywhere. An object never contains itself, also not further down
    children: { kind: Kind, id: string }[];
    source: InformationSource | null;
    sourceMethod: SourceMethod | null;
}
