import { defineStore } from "pinia";
import { computed } from "vue";
import type { External } from "../../types/external.types";
import { useResourceStore, type Slot } from "./resource.store";

// The external elements among the resources, in the shape the app uses for them
export const useExternalStore = defineStore('external', () => {
    const resourceStore = useResourceStore();

    const externals = computed<External[]>(() => resourceStore.resources
        .filter(resource => resource.type === 'external')
        .map(resource => {
            const fieldRefs = (slot: Slot) => resourceStore.getSlot(resource, slot).fieldIds
                .map(informationFieldId => ({ informationFieldId, position: slot === 'receives' ? 1 : 0 }));
            const objectRefs = (slot: Slot) => resourceStore.getSlot(resource, slot).objectIds
                .map(informationObjectId => ({ informationObjectId, position: slot === 'receives' ? 1 : 0 }));
            return {
                id: resource.id,
                type: 'external',
                name: resource.name,
                externalOrganisation: resource.externalOrganisation ?? '',
                owner: resource.owner ?? '',
                kind: resource.kind ?? 'unknown',
                description: resource.description ?? '',
                providedInformationFieldRefs: fieldRefs('provides'),
                providedInformationObjectRefs: objectRefs('provides'),
                receivedInformationFieldRefs: fieldRefs('receives'),
                receivedInformationObjectRefs: objectRefs('receives')
            };
        })
    );

    return { externals };
});
