import { defineStore } from "pinia";
import { ref } from "vue";

import api from "../../helpers/axios";
import type { SourceMethod, SourceTarget } from "../../types/informationField.type";
import type { InformationObject } from "../../types/informationObject.type";


export const useInformationObjectStore = defineStore('informationObject', () => {
    const informationObjects = ref<Map<string, InformationObject>>(new Map());

    // An object that did not change stays the same object, so what shows it is not drawn again
    function setInformationObjects(objects: InformationObject[]) {
        objects.forEach(object => {
            const known = informationObjects.value.get(object.id);
            if (!known || JSON.stringify(known) !== JSON.stringify(object)) informationObjects.value.set(object.id, object);
        });
    }

    function getInformationObject(id: string) {
        return informationObjects.value.get(id);
    }

    // These objects with everything in their definitions, also further down: the objects themselves are part of it
    function getContents(ids: string[]) {
        const fieldIds = new Set<string>();
        const objectIds = new Set<string>();
        const visit = (id: string) => {
            if (objectIds.has(id)) return;
            objectIds.add(id);
            informationObjects.value.get(id)?.children.forEach(child => {
                if (child.kind === 'field') fieldIds.add(child.id);
                else visit(child.id);
            });
        };
        ids.forEach(visit);
        return { fieldIds, objectIds };
    }

    // The objects that have this field or object directly in their definition
    function getContainingObjects(informationId: string) {
        return [...informationObjects.value.values()].filter(object => object.children.some(child => child.id === informationId));
    }

    // All objects of the environment; the resources only bring in the objects they use
    async function fetchInformationObjects() {
        const res = await api.get<InformationObject[]>('/informationObjects');
        setInformationObjects(res.data);
    }

    // Sets the resource or file the object originates from; null removes the source
    async function setSource(id: string, target: SourceTarget | null) {
        const res = await api.patch<InformationObject>(`/informationObjects/${id}/source`, target ?? { resourceId: null });
        informationObjects.value.set(id, res.data);
        return res.data;
    }

    // Sets how the object comes into being at its source; null removes the method
    async function setSourceMethod(id: string, sourceMethod: SourceMethod | null) {
        const res = await api.patch<InformationObject>(`/informationObjects/${id}/sourceMethod`, { sourceMethod });
        informationObjects.value.set(id, res.data);
    }

    // What still uses the object: it can only be deleted when nothing does
    async function fetchUsage(id: string) {
        const res = await api.get<{ usage: string[] }>(`/informationObjects/${id}/usage`);
        return res.data.usage;
    }

    async function deleteInformationObject(id: string) {
        await api.delete(`/informationObjects/${id}`);
        informationObjects.value.delete(id);
    }

    return { informationObjects, setInformationObjects, getInformationObject, getContents, getContainingObjects, fetchInformationObjects, setSource, setSourceMethod, fetchUsage, deleteInformationObject };

});