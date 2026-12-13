import api from "../helpers/axios";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { refreshAfterChange } from "./refresh";
import type { Resource } from "../types/resource.type";
import type { InformationField } from "../types/informationField.type";
import type { InformationObject } from "../types/informationObject.type";

type AddInformationObjectFieldRequest =
    | {
          fieldName: string;
      }
    | {
          informationFieldId: string;
      };

interface AddInformationObjectFieldResponse {
    informationObject: InformationObject;
    informationFields: InformationField[];
    resource?: Resource;
}

// The application whose standalone field list the field is moved out of or into
export interface FieldApplicationOrigin {
    applicationId: string;
    direction: 'input' | 'output';
}

interface DeleteInformationObjectFieldResponse {
    informationObject: InformationObject;
    resource?: Resource;
}

export function useInformationObjectService() {
    const informationObjectStore = useInformationObjectStore();
    const informationFieldStore = useInformationFieldStore();
    const resourceStore = useResourceStore();

    async function addInformationFieldToInformationObject(
        informationObjectId: string,
        informationField: AddInformationObjectFieldRequest,
        fromApplication?: FieldApplicationOrigin
    ) {
        const res = await api.post<AddInformationObjectFieldResponse>(
            `/informationObjects/${informationObjectId}/informationFields`,
            {
                informationField,
                fromResource: fromApplication && { resourceId: fromApplication.applicationId, dataSection: fromApplication.direction }
            }
        );
        if (res.data.resource) {
            resourceStore.setResource(res.data.resource);
        }
        // Fields first, so the object never references a field that is not in the store yet
        informationFieldStore.setInformationFields(res.data.informationFields);
        informationObjectStore.setInformationObjects([res.data.informationObject]);
        // What an object holds decides what goes along the flows of the places that hold it
        await refreshAfterChange();
    }

    async function deleteInformationFieldFromInformationObject(
        informationObjectId: string,
        informationFieldId: string,
        toApplication?: FieldApplicationOrigin
    ) {
        const res = await api.delete<DeleteInformationObjectFieldResponse>(
            `/informationObjects/${informationObjectId}/informationFields/${informationFieldId}`,
            {
                params: toApplication && { resourceId: toApplication.applicationId, dataSection: toApplication.direction }
            }
        );
        informationObjectStore.setInformationObjects([res.data.informationObject]);
        if (res.data.resource) {
            resourceStore.setResource(res.data.resource);
        }
        await refreshAfterChange();
    }

    // fromApplication: the field is removed from the standalone list of this application
    // toApplication: the field is put back into the standalone list of this application
    async function moveInformationFieldToInformationObject(
        informationFieldId: string,
        fromInformationObjectId: string | undefined,
        toInformationObjectId: string | undefined,
        fromApplication?: FieldApplicationOrigin,
        toApplication?: FieldApplicationOrigin
    ) {
        if (fromInformationObjectId === toInformationObjectId) return;

        if (toInformationObjectId) {
            await addInformationFieldToInformationObject(toInformationObjectId, { informationFieldId }, fromApplication);
        }
        if (fromInformationObjectId) {
            await deleteInformationFieldFromInformationObject(fromInformationObjectId, informationFieldId, toApplication);
        }
    }

    return { addInformationFieldToInformationObject, deleteInformationFieldFromInformationObject, moveInformationFieldToInformationObject }
}
