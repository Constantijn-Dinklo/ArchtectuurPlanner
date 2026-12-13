import type { InformationField, InformationSource, SourceMethod } from "./informationField.type";
import type { PartType } from "./connection.types";
import type { DataSection } from "./resource.type";

export type AddInformationObjectRequest =
    | {
          objectName: string;
      }
    | {
          informationObjectId: string;
          // Where it comes from; without a data section the routes decide
          source: { resourceId: string, dataSection: DataSection };
          // The connection the information comes through; none inside one resource
          connectionId?: string | null;
      };

export interface InformationObject {
    id: string;
    objectName: string;
    informationFieldIds: string[];
    source: InformationSource | null;
    sourceMethod: SourceMethod | null;
}

export interface ResolvedInformationObject
    extends Omit<InformationObject, 'informationFieldIds'> {
    informationFields: InformationField[];
}

export interface AccessibleInformationObject extends ResolvedInformationObject {
    accessibleFromId: string;
    accessibleFromType: PartType;
}
