import { useApiStore } from "../stores/api.store";
import { useSendableInformationService } from "./sendableInformation.service";
import type { ConnectionEndTarget, InformationOption } from "../types/connectionEnd.types";

export function byLabel(options: Map<string, InformationOption>) {
    return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}

// What can be read from one end of a connection: what it can send (the data sections of its type that send, or those of the
// tables or files reached through it), and through an api only what the api sends. The backend checks every flow
// against the same rule (DATA_ROLES)
export function useConnectionEndOptions() {
    const apiStore = useApiStore();
    const sendableInformationService = useSendableInformationService();

    function getEndFieldOptions(end: ConnectionEndTarget, fields = new Map<string, InformationOption>()) {
        const apiFieldIds = end.apiId ? apiStore.getApi(end.apiId)?.informationFieldIds ?? [] : undefined;
        sendableInformationService.getSendableFields(end.resourceId)
            .filter(field => !apiFieldIds || apiFieldIds.includes(field.id))
            .forEach(field => fields.set(field.id, { id: field.id, label: field.label }));
        return fields;
    }

    function getEndObjectOptions(end: ConnectionEndTarget, objects = new Map<string, InformationOption>()) {
        const apiObjectIds = end.apiId ? apiStore.getApi(end.apiId)?.informationObjectIds ?? [] : undefined;
        sendableInformationService.getSendableObjects(end.resourceId)
            .filter(informationObject => !apiObjectIds || apiObjectIds.includes(informationObject.id))
            .forEach(informationObject => objects.set(informationObject.id, { id: informationObject.id, label: informationObject.objectName }));
        return objects;
    }

    return { getEndFieldOptions, getEndObjectOptions };
}
