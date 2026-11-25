import { useApiStore } from "../../stores/api.store";
import { useResourceStore } from "../../stores/resources/resource.store";
import type { External } from "../../types/external.types";

export type ProvidedFieldRequest = { fieldName: string } | { informationFieldId: string };
export type ProvidedObjectRequest = { objectName: string } | { informationObjectId: string };

export function useExternalService() {
    const resourceStore = useResourceStore();
    const apiStore = useApiStore();

    function fetchExternals() {
        return resourceStore.fetchResources();
    }

    async function createExternal(name: string) {
        await resourceStore.createResource('external', name);
    }

    async function updateExternal(id: string, patch: Partial<Pick<External, 'name' | 'externalOrganisation' | 'owner' | 'kind' | 'description'>>) {
        await resourceStore.updateResource(id, patch);
    }

    async function deleteExternal(id: string) {
        const res = await resourceStore.deleteResource(id);
        // The apis of the external element are removed with it
        if (res) apiStore.apis = apiStore.apis.filter(externalApi => externalApi.applicationId !== id);
    }

    function addProvidedInformationField(id: string, informationField: ProvidedFieldRequest) {
        return resourceStore.addInformation(id, 'provides', 'field', informationField);
    }

    function removeProvidedInformationField(id: string, informationFieldId: string) {
        return resourceStore.removeInformation(id, 'provides', 'field', informationFieldId);
    }

    function addProvidedInformationObject(id: string, informationObject: ProvidedObjectRequest) {
        return resourceStore.addInformation(id, 'provides', 'object', informationObject);
    }

    function removeProvidedInformationObject(id: string, informationObjectId: string) {
        return resourceStore.removeInformation(id, 'provides', 'object', informationObjectId);
    }

    return {
        fetchExternals,
        createExternal,
        updateExternal,
        deleteExternal,
        addProvidedInformationField,
        removeProvidedInformationField,
        addProvidedInformationObject,
        removeProvidedInformationObject
    };
}
