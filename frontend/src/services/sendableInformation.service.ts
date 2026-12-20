import { useResourceInformationService } from "./resourceInformation.service";
import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { findDataSection, getSendingDataSection, type Kind } from "../types/resource.type";

export interface SendableField {
    id: string;
    fieldName: string;
    // The objects the field is part of; empty when it is only sent as a field of its own
    objectNames: string[];
    label: string;
}

export interface SendableObject {
    id: string;
    objectName: string;
}

export interface MissingInformation {
    kind: Kind;
    id: string;
    name: string;
    warning: string;
}

// The information a resource can pass on to another resource: what is in its sending data sections (the output of an
// application or script, what an external element provides, the columns of a table), including the fields inside
// the objects it sends
export function useSendableInformationService() {
    const resourceInformationService = useResourceInformationService();
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();

    function getSendableFields(resourceId: string): SendableField[] {
        return resourceInformationService.getSentFields(resourceId, true).map(field => {
            const objectNames = field.objectNames ?? [];
            return {
                id: field.id,
                fieldName: field.fieldName,
                objectNames,
                label: objectNames.length ? `${field.fieldName} (${objectNames.join(', ')})` : field.fieldName
            };
        });
    }

    function getSendableObjects(resourceId: string): SendableObject[] {
        return resourceInformationService.getSentObjects(resourceId)
            .map(informationObject => ({ id: informationObject.id, objectName: informationObject.objectName }));
    }

    // What an api of the resource carries, but the resource no longer has to send: nothing can bring it to the api
    function getMissing(resourceId: string, fieldIds: string[], objectIds: string[]): MissingInformation[] {
        const resource = resourceStore.getResource(resourceId);
        const section = resource && getSendingDataSection(resource.type);
        const label = section && findDataSection(resource.type, section)?.label.toLowerCase();
        const warning = `${resource?.name ?? 'The resource'} no longer has this in its ${label ?? 'output'}, so nothing brings it to this API`;

        const sendableFieldIds = new Set(getSendableFields(resourceId).map(field => field.id));
        const sendableObjectIds = new Set(getSendableObjects(resourceId).map(informationObject => informationObject.id));
        return [
            ...objectIds.filter(id => !sendableObjectIds.has(id)).map(id => ({
                kind: 'object' as const, id, warning, name: informationObjectStore.getInformationObject(id)?.objectName ?? 'Unknown object'
            })),
            ...fieldIds.filter(id => !sendableFieldIds.has(id)).map(id => ({
                kind: 'field' as const, id, warning, name: informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field'
            }))
        ];
    }

    return { getSendableFields, getSendableObjects, getMissing };
}
