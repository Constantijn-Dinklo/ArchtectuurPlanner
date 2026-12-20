import api from "../helpers/axios";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { refreshAfterChange } from "./refresh";
import type { InformationField } from "../types/informationField.type";
import type { InformationObject } from "../types/informationObject.type";
import type { Kind } from "../types/resource.type";

// What goes in the definition of an object: an existing field or object, or a new one with this name
export type ObjectChildToAdd = { kind: Kind } & ({ id: string } | { name: string });

interface AddChildResponse {
    informationFields: InformationField[];
    // The object with every object in it
    informationObjects: InformationObject[];
}

// Changes the definition of an object. What is in the object at one place is changed there (moveInformation and
// addInformation in the resource store), which adds it to the definition as well
export function useInformationObjectService() {
    const informationObjectStore = useInformationObjectStore();
    const informationFieldStore = useInformationFieldStore();

    async function addChild(informationObjectId: string, child: ObjectChildToAdd) {
        const res = await api.post<AddChildResponse>(`/informationObjects/${informationObjectId}/children`, child);
        // Fields first, so the object never references a field that is not in the store yet
        informationFieldStore.setInformationFields(res.data.informationFields);
        informationObjectStore.setInformationObjects(res.data.informationObjects);
    }

    // Only possible when no place has it in the object
    async function removeChild(informationObjectId: string, childId: string) {
        const res = await api.delete<{ informationObject: InformationObject }>(`/informationObjects/${informationObjectId}/children/${childId}`);
        informationObjectStore.setInformationObjects([res.data.informationObject]);
        // The apis that carry the object no longer let it through
        await refreshAfterChange();
    }

    return { addChild, removeChild };
}
