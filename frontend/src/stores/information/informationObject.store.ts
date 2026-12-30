import { defineStore } from "pinia";
import { ref } from "vue";

import api from "../../helpers/axios";
import type { SourceMethod, SourceTarget } from "../../types/informationField.type";
import type { InformationObject } from "../../types/informationObject.type";


export const useInformationObjectStore = defineStore('informationObject', () => {
    const informationObjects = ref<Map<string, InformationObject>>(new Map());

    function setInformationObjects(objects: InformationObject[]) {
        objects.forEach(object => {
            const known = informationObjects.value.get(object.id);
            if (!known || JSON.stringify(known) !== JSON.stringify(object)) informationObjects.value.set(object.id, object);
        });
    }

    function getInformationObject(id: string) {
        return informationObjects.value.get(id);
    }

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

    function getContainingObjects(informationId: string) {
        return [...informationObjects.value.values()].filter(object => object.children.some(child => child.id === informationId));
    }

    async function fetchInformationObjects() {
        const res = await api.get<InformationObject[]>('/informationObjects');
        setInformationObjects(res.data);
    }

    async function setSource(id: string, target: SourceTarget | null) {
        const res = await api.patch<InformationObject>(`/informationObjects/${id}/source`, target ?? { resourceId: null });
        informationObjects.value.set(id, res.data);
        return res.data;
    }

    async function setSourceMethod(id: string, sourceMethod: SourceMethod | null) {
        const res = await api.patch<InformationObject>(`/informationObjects/${id}/sourceMethod`, { sourceMethod });
        informationObjects.value.set(id, res.data);
    }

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