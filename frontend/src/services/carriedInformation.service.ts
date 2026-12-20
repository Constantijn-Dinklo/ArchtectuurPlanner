import { useInformationObjectStore } from "../stores/information/informationObject.store";
import type { Api } from "../stores/api.store";
import type { Kind } from "../types/resource.type";

// What an api says goes through it: its fields, its objects and everything in those objects. The same rule as the
// backend (getCarriedInformation)
export function useCarriedInformationService() {
    const informationObjectStore = useInformationObjectStore();

    function getCarried(api: Api | undefined) {
        const contents = informationObjectStore.getContents(api?.informationObjectIds ?? []);
        return { fieldIds: new Set([...api?.informationFieldIds ?? [], ...contents.fieldIds]), objectIds: contents.objectIds };
    }

    function carries(api: Api | undefined, kind: Kind, informationId: string) {
        const { fieldIds, objectIds } = getCarried(api);
        return (kind === 'field' ? fieldIds : objectIds).has(informationId);
    }

    return { getCarried, carries };
}
