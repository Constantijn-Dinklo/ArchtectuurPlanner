import { defineStore } from "pinia";
import { computed } from "vue";
import type { Component, ComponentKind, FileType, InformationSlot } from "../../types/component.types";
import { refreshReceivedInformation } from "../../services/receivedInformation";
import { useInformationRelationStore } from "../information/informationRelation.store";
import { useConnectionStore } from "../connection.store";
import { useResourceStore, type StoredResource } from "./resource.store";

const COMPONENT_KINDS: ComponentKind[] = ['script', 'file', 'table'];

// The components among the resources: scripts in applications and file locations, files in file locations, tables in
// databases. Shown in the shape the app uses for them
export const useComponentStore = defineStore('component', () => {
    const resourceStore = useResourceStore();

    function toComponent(resource: StoredResource): Component {
        const parent = resource.parentId ? resourceStore.getResource(resource.parentId) : undefined;
        const input = resourceStore.getSlot(resource, 'input');
        const output = resourceStore.getSlot(resource, 'output');
        const contains = resourceStore.getSlot(resource, 'contains');
        return {
            id: resource.id,
            kind: resource.type as ComponentKind,
            name: resource.name,
            description: resource.description ?? '',
            resourceId: resource.parentId ?? '',
            resourceType: (parent?.type ?? 'application') as Component['resourceType'],
            inputInformationFieldIds: input.fieldIds,
            inputInformationObjectIds: input.objectIds,
            outputInformationFieldIds: output.fieldIds,
            outputInformationObjectIds: output.objectIds,
            informationFieldIds: contains.fieldIds,
            informationObjectIds: contains.objectIds,
            fileType: resource.fileType ?? 'other'
        };
    }

    const components = computed<Component[]>(() => resourceStore.resources
        .filter(resource => COMPONENT_KINDS.includes(resource.type as ComponentKind))
        .map(toComponent)
    );

    function getComponent(id: string) {
        return components.value.find(component => component.id === id);
    }

    function getResourceComponents(resourceId: string) {
        return components.value.filter(component => component.resourceId === resourceId);
    }

    function fetchComponents() {
        return resourceStore.fetchResources();
    }

    // Returns the new component, or undefined when it could not be made
    async function createComponent(resourceId: string, kind: ComponentKind, name: string, fileType?: FileType) {
        const resource = await resourceStore.createResource(kind, name, { parentId: resourceId, fileType });
        return resource ? toComponent(resource) : undefined;
    }

    async function updateComponent(id: string, patch: Partial<Pick<Component, 'name' | 'description' | 'fileType'>>) {
        await resourceStore.updateResource(id, patch);
    }

    // The connections and relations of a removed script or table are gone as well
    async function deleteComponent(id: string) {
        if (!await resourceStore.deleteResource(id)) return;
        await Promise.all([
            refreshReceivedInformation(),
            useInformationRelationStore().fetchInformationRelations(),
            useConnectionStore().fetchConnections()
        ]);
    }

    // slot: 'input' or 'output' for a script, 'contains' for a file or table
    function addInformationField(id: string, slot: InformationSlot, informationField: object) {
        return resourceStore.addInformation(id, slot, 'field', informationField);
    }

    function removeInformationField(id: string, slot: InformationSlot, informationFieldId: string) {
        return resourceStore.removeInformation(id, slot, 'field', informationFieldId);
    }

    function addInformationObject(id: string, slot: InformationSlot, informationObject: object) {
        return resourceStore.addInformation(id, slot, 'object', informationObject);
    }

    function removeInformationObject(id: string, slot: InformationSlot, informationObjectId: string) {
        return resourceStore.removeInformation(id, slot, 'object', informationObjectId);
    }

    return {
        components,
        getComponent,
        getResourceComponents,
        fetchComponents,
        createComponent,
        updateComponent,
        deleteComponent,
        addInformationField,
        removeInformationField,
        addInformationObject,
        removeInformationObject
    };
});
