import { defineStore } from "pinia";
import { computed } from "vue";

import type { Application } from "../../types/application.types";
import type { InformationFieldReference } from "../../types/informationField.type";
import type { InformationObjectReference } from "../../types/informationObject.type";
import { useResourceStore, type StoredResource } from "./resource.store";
import { useInformationRelationStore } from "../information/informationRelation.store";

// The applications among the resources, in the shape the app uses for them
export const useApplicationStore = defineStore('application', () => {
    const resourceStore = useResourceStore();
    const informationRelationStore = useInformationRelationStore();

    // Information counts as received (position 1) when a relation brings it into the input from another resource, or
    // into the output from the input of the application itself. Otherwise it was made in the application (position 0)
    function isReceived(applicationId: string, informationId: string, slot: 'input' | 'output') {
        return [...informationRelationStore.fieldRelations, ...informationRelationStore.objectRelations].some(relation => {
            const id = 'informationFieldId' in relation ? relation.informationFieldId : relation.informationObjectId;
            if (id !== informationId || relation.targetResourceId !== applicationId) return false;
            return slot === 'input' ? relation.sourceResourceId !== applicationId : relation.sourceResourceId === applicationId;
        });
    }

    function toApplication(resource: StoredResource): Application {
        const fieldRefs = (slot: 'input' | 'output'): InformationFieldReference[] => resourceStore.getSlot(resource, slot).fieldIds
            .map(informationFieldId => ({ informationFieldId, position: isReceived(resource.id, informationFieldId, slot) ? 1 : 0 }));
        const objectRefs = (slot: 'input' | 'output'): InformationObjectReference[] => resourceStore.getSlot(resource, slot).objectIds
            .map(informationObjectId => ({ informationObjectId, position: isReceived(resource.id, informationObjectId, slot) ? 1 : 0 }));
        return {
            id: resource.id,
            type: 'application',
            name: resource.name,
            version: resource.version ?? '',
            developer: resource.developer ?? '',
            hosting: resource.hosting ?? 'unknown',
            websiteUrl: resource.websiteUrl ?? '',
            inputInformationFieldRefs: fieldRefs('input'),
            outputInformationFieldRefs: fieldRefs('output'),
            inputInformationObjectRefs: objectRefs('input'),
            outputInformationObjectRefs: objectRefs('output')
        };
    }

    const applications = computed<Application[]>(() =>
        resourceStore.resources.filter(resource => resource.type === 'application').map(toApplication)
    );

    function createAppliction(name: string) {
        return resourceStore.createResource('application', name);
    }

    async function updateApplication(id: string, patch: Partial<Pick<Application, 'name' | 'version' | 'developer' | 'hosting' | 'websiteUrl'>>) {
        const resource = await resourceStore.updateResource(id, patch);
        return resource ? toApplication(resource) : undefined;
    }

    function deleteApplication(id: string) {
        return resourceStore.deleteResource(id);
    }

    return { applications, createAppliction, updateApplication, deleteApplication }
});
