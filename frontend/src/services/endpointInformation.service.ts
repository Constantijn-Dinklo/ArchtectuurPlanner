import { useEndpointStore } from "../stores/endpoint.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import type { InformationField } from "../types/informationField.type";
import type { Endpoint } from "../stores/endpoint.store";
import { useResourceInformationService } from "./resourceInformation.service";

export interface HeldField {
    id: string;
    fieldName: string;
    // The objects of the resource the field is part of; empty when the resource has it as a standalone field
    objectNames: string[];
    label: string;
}

export interface HeldObject {
    id: string;
    objectName: string;
}

// The information a resource holds, and therefore can show in its endpoints: what is in all its data sections and in those of
// the resources inside it (the scripts of an application, the tables of a database), including the fields inside
// its objects
export function useEndpointInformationService() {
    const endpointStore = useEndpointStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const resourceInformationService = useResourceInformationService();

    function getHeldFields(resourceId: string): HeldField[] {
        const fields = new Map<string, HeldField>();
        function addField(field: InformationField, objectName?: string) {
            const heldField = fields.get(field.id) ?? { id: field.id, fieldName: field.fieldName, objectNames: [], label: field.fieldName };
            if (objectName && !heldField.objectNames.includes(objectName)) {
                heldField.objectNames.push(objectName);
                heldField.label = `${field.fieldName} (${heldField.objectNames.join(', ')})`;
            }
            fields.set(field.id, heldField);
        }

        const held = resourceInformationService.getHeldInformation(resourceId);
        held.fieldIds.forEach(fieldId => {
            const field = informationFieldStore.getInformationField(fieldId);
            if (field) addField(field);
        });
        held.objectIds.forEach(objectId => {
            const informationObject = informationObjectStore.getInformationObject(objectId);
            informationObject?.informationFieldIds.forEach(fieldId => {
                const field = informationFieldStore.getInformationField(fieldId);
                if (field) addField(field, informationObject.objectName);
            });
        });
        return [...fields.values()];
    }

    function getHeldObjects(resourceId: string): HeldObject[] {
        return resourceInformationService.getHeldInformation(resourceId).objectIds
            .map(objectId => informationObjectStore.getInformationObject(objectId))
            .filter(informationObject => informationObject !== undefined)
            .map(informationObject => ({ id: informationObject.id, objectName: informationObject.objectName }));
    }

    // The information an endpoint uses that cannot reach it: neither the resource nor anything inside it holds it.
    // Shown as an error
    function getMissingInformation(endpoint: Endpoint) {
        const heldFieldIds = new Set(getHeldFields(endpoint.resourceId).map(field => field.id));
        const heldObjectIds = new Set(getHeldObjects(endpoint.resourceId).map(informationObject => informationObject.id));

        return {
            fields: endpoint.informationFieldIds
                .filter(fieldId => !heldFieldIds.has(fieldId))
                .map(fieldId => ({ id: fieldId, fieldName: informationFieldStore.getInformationField(fieldId)?.fieldName ?? 'Unknown field' })),
            objects: endpoint.informationObjectIds
                .filter(objectId => !heldObjectIds.has(objectId))
                .map(objectId => ({ id: objectId, objectName: informationObjectStore.getInformationObject(objectId)?.objectName ?? 'Unknown object' }))
        };
    }

    // Whether the field is used in an endpoint of the resource, directly or inside an object
    function isFieldInEndpoint(resourceId: string, informationFieldId: string) {
        return endpointStore.getResourceEndpoints(resourceId).some(endpoint =>
            endpoint.informationFieldIds.includes(informationFieldId) ||
            endpoint.informationObjectIds.some(objectId =>
                informationObjectStore.getInformationObject(objectId)?.informationFieldIds.includes(informationFieldId)
            )
        );
    }

    function isObjectInEndpoint(resourceId: string, informationObjectId: string) {
        return endpointStore.getResourceEndpoints(resourceId).some(endpoint =>
            endpoint.informationObjectIds.includes(informationObjectId)
        );
    }

    return { getHeldFields, getHeldObjects, getMissingInformation, isFieldInEndpoint, isObjectInEndpoint };
}
