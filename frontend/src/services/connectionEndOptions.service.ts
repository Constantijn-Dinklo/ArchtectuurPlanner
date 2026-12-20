import { useApiStore } from "../stores/api.store";
import { useSendableInformationService } from "./sendableInformation.service";
import { useCarriedInformationService } from "./carriedInformation.service";
import type { ConnectionEndTarget, InformationOption } from "../types/connectionEnd.types";

export function byLabel(options: Map<string, InformationOption>) {
    return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}

// What can be read from one end of a connection: what it can send (the data sections of its type that send, or those of the
// tables or files reached through it), and through an api only what the api sends. The backend checks every flow
// against the same rule (DATA_ROLES), and only lets through an api what it carries: its fields and objects, and
// everything inside its objects
export function useConnectionEndOptions() {
    const apiStore = useApiStore();
    const { getCarried } = useCarriedInformationService();
    const sendableInformationService = useSendableInformationService();

    function getEndFieldOptions(end: ConnectionEndTarget, fields = new Map<string, InformationOption>()) {
        const apiFieldIds = end.apiId ? getCarried(apiStore.getApi(end.apiId)).fieldIds : undefined;
        sendableInformationService.getSendableFields(end.resourceId)
            .filter(field => !apiFieldIds || apiFieldIds.has(field.id))
            .forEach(field => fields.set(field.id, { id: field.id, label: field.label }));
        return fields;
    }

    function getEndObjectOptions(end: ConnectionEndTarget, objects = new Map<string, InformationOption>()) {
        const apiObjectIds = end.apiId ? getCarried(apiStore.getApi(end.apiId)).objectIds : undefined;
        sendableInformationService.getSendableObjects(end.resourceId)
            .filter(informationObject => !apiObjectIds || apiObjectIds.has(informationObject.id))
            .forEach(informationObject => objects.set(informationObject.id, { id: informationObject.id, label: informationObject.label }));
        return objects;
    }

    return { getEndFieldOptions, getEndObjectOptions };
}
