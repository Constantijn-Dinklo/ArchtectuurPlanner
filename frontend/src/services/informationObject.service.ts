import api from "../helpers/axios";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { refreshAfterChange } from "./refresh";
import type { InformationField } from "../types/informationField.type";
import type { InformationObject } from "../types/informationObject.type";
import type { Kind } from "../types/resource.type";

export type ObjectChildToAdd = { kind: Kind } & ({ id: string } | { name: string });

interface AddChildResponse {
    informationFields: InformationField[];
    informationObjects: InformationObject[];
}

export function useInformationObjectService() {
    const informationObjectStore = useInformationObjectStore();
    const informationFieldStore = useInformationFieldStore();

    async function addChild(informationObjectId: string, child: ObjectChildToAdd) {
        const res = await api.post<AddChildResponse>(`/informationObjects/${informationObjectId}/children`, child);
        // Fields first, so the object never references a field that is not in the store yet
        informationFieldStore.setInformationFields(res.data.informationFields);
        informationObjectStore.setInformationObjects(res.data.informationObjects);
    }

    async function removeChild(informationObjectId: string, childId: string) {
        const res = await api.delete<{ informationObject: InformationObject }>(`/informationObjects/${informationObjectId}/children/${childId}`);
        informationObjectStore.setInformationObjects([res.data.informationObject]);
        await refreshAfterChange();
    }

    return { addChild, removeChild };
}
