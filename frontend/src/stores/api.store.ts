import { defineStore } from "pinia";
import { ref } from "vue";
import api from "../helpers/axios";
import { mergeById, shareRequest } from "../helpers/mergeById";
import { useToast } from "primevue";
import { refreshAfterChange } from "../services/refresh";
import type { Entry, Kind } from "../types/resource.type";


export interface Api {
    id: string;
    // The application or external element that publishes it
    ownerId: string;
    url: string;
    hasAuthentication: boolean;
    // What is sent through this api, as entries of its own: in an object the parts of it the api carries
    information: Entry[];
}

export const useApiStore = defineStore('api', () => {
    const apis = ref<Api[]>([]);

    const toast = useToast();

    // Shared, so an answer from before a change never comes after the one from after it
    const fetchApis = shareRequest(async () => {
        const res = await api.get<Api[]>('/apis');
        apis.value = mergeById(apis.value, res.data);
    });

    async function commitApi(ownerId: string, url: string){
        if(!url) { return; }

        const res = await api.post('/apis', {
            url: url,
            ownerId
        });
        apis.value.push(res.data);
        return res.data as Api;
    }

    async function updateApi(id: string, patch: Partial<Api>) {
        const res = await api.patch(`/apis/${id}`, patch);
        const apiUpdate = apis.value.find(a => a.id === id);
        if(!apiUpdate) return;
        const result: Api = Object.assign(apiUpdate, res.data);
        return result;
    }

    async function deleteApi(id: string) {
        try {
            const res = await api.delete(`/apis/${id}`);
            if(!res) return;
            apis.value = apis.value.filter((api) => api.id !== id);
            // Scripts that read through a removed api stay connected to its application
            await refreshAfterChange();
        }
        catch(error: any) {
            if(error.response?.status === 409){
                toast.add({
                    severity: 'warn',
                    summary: error.response.data.message,
                    life: 3000
                })
            }
        }
    }

    function setApi(updated: Api) {
        const existing = apis.value.find(a => a.id === updated.id);
        if(existing) {
            Object.assign(existing, updated);
        }
    }

    // What the owner of the api sends on, an object with everything in it there except the entries left out. parentEntryId:
    // the object in the api it goes in
    async function addInformation(apiId: string, kind: Kind, informationId: string, parentEntryId: string | null = null, leaveOut: string[] = []) {
        return changeInformation(() => api.post<Api>(`/apis/${apiId}/information`, { kind, informationId, parentEntryId, leaveOut }));
    }

    // What the api no longer carries, no longer goes through its connections either
    async function removeInformation(apiId: string, entryId: string) {
        await changeInformation(() => api.delete<Api>(`/apis/${apiId}/information/${entryId}`));
    }

    // Returns whether it was saved
    async function changeInformation(change: () => Promise<{ data: Api }>) {
        try {
            setApi((await change()).data);
            await refreshAfterChange();
            return true;
        }
        catch(error: any) {
            toast.add({
                severity: 'warn',
                summary: error.response?.data?.error ?? 'Could not change what the API sends',
                life: 3000
            });
            return false;
        }
    }

    function getApi(id: string): Api | undefined{
        return apis.value.find((api) => api.id === id);
    }

    function getOwnerApis(ownerId: string) {
        return apis.value.filter((api) => api.ownerId === ownerId);
    }

    return { apis, fetchApis, commitApi, updateApi, deleteApi, getApi, getOwnerApis, addInformation, removeInformation }
})