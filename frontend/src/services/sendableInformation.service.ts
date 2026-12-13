import { useResourceInformationService } from "./resourceInformation.service";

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

// The information a resource can pass on to another resource: what is in its sending data sections (the output of an
// application or script, what an external element provides, the columns of a table), including the fields inside
// the objects it sends
export function useSendableInformationService() {
    const resourceInformationService = useResourceInformationService();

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

    return { getSendableFields, getSendableObjects };
}
