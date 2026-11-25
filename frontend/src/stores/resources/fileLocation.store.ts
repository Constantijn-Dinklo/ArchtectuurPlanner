import { defineStore } from "pinia";
import { computed } from "vue";
import { useResourceStore } from "./resource.store";

export interface FileLocation {
    id: string;
    name: string;
    type: 'fileLocation';
}

// The file locations among the resources
export const useFileLocationStore = defineStore('fileLocations', () => {
    const resourceStore = useResourceStore();

    const fileLocations = computed<FileLocation[]>(() => resourceStore.resources
        .filter(resource => resource.type === 'fileLocation')
        .map(resource => ({ id: resource.id, name: resource.name, type: 'fileLocation' }))
    );

    function fetchFileLocations() {
        return resourceStore.fetchResources();
    }

    function createFileLocation(name: string) {
        return resourceStore.createResource('fileLocation', name);
    }

    // Its files and scripts go with it
    function deleteFileLocation(id: string) {
        return resourceStore.deleteResource(id);
    }

    return { fileLocations, fetchFileLocations, createFileLocation, deleteFileLocation }
})
