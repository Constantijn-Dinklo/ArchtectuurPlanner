import { useApplicationStore } from "../../stores/resources/application.store";
import { useResourceStore } from "../../stores/resources/resource.store";
import type { AddInformationObjectRequest } from "../../types/informationObject.type";
import type { AddInformationFieldRequest } from "../../types/informationField.type";

export function useApplicationService() {
    const applicationStore = useApplicationStore();
    const resourceStore = useResourceStore();

    function fetchApplications() {
        return resourceStore.fetchResources();
    }

    async function createAppliction(name: string) {
        await applicationStore.createAppliction(name);
    }

    async function deleteApplication(applicationId: string) {
        await applicationStore.deleteApplication(applicationId);
    }

    function addApplicationInformationField(applicationId: string, informationField: AddInformationFieldRequest, direction: 'input' | 'output' = 'input') {
        return resourceStore.addInformation(applicationId, direction, 'field', informationField);
    }

    function deleteApplicationInformationField(applicationId: string, informationFieldId: string, direction: 'input' | 'output' = 'input') {
        return resourceStore.removeInformation(applicationId, direction, 'field', informationFieldId);
    }

    function addApplictionInformationObject(applicationId: string, informationObject: AddInformationObjectRequest, direction: 'input' | 'output' = 'input') {
        return resourceStore.addInformation(applicationId, direction, 'object', informationObject);
    }

    function deleteApplicationInformationObject(applicationId: string, informationObjectId: string, direction: 'input' | 'output' = 'input') {
        return resourceStore.removeInformation(applicationId, direction, 'object', informationObjectId);
    }

    return { fetchApplications, createAppliction, deleteApplication, addApplicationInformationField, deleteApplicationInformationField, addApplictionInformationObject, deleteApplicationInformationObject }
}
