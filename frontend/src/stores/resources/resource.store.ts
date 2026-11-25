import { defineStore } from "pinia";
import { ref } from "vue";
import { useToast } from "primevue";
import api from "../../helpers/axios";
import type { InformationField } from "../../types/informationField.type";
import type { InformationObject } from "../../types/informationObject.type";
import { useInformationFieldStore } from "../information/informationField.store";
import { useInformationObjectStore } from "../information/informationObject.store";
import { useInformationRelationStore } from "../information/informationRelation.store";
import { useViewStore } from "../canvas/view.store";

// Every resource as the backend stores it: one model for servers, applications, scripts, databases, tables, ...
// The stores per type (applications, databases, components, ...) show these resources in the shape the rest of the
// app still uses

export type StoredResourceType = 'server' | 'application' | 'database' | 'fileLocation' | 'external' | 'script' | 'file' | 'table';

// Where a resource holds information. Only the slots of its type are there
export type Slot = 'input' | 'output' | 'contains' | 'provides' | 'receives';

export interface SlotInformation {
    fieldIds: string[];
    objectIds: string[];
}

export interface StoredResource {
    id: string;
    type: StoredResourceType;
    name: string;
    description: string;
    // The resource it is inside of; null when it is on its own
    parentId: string | null;
    information: Partial<Record<Slot, SlotInformation>>;

    // The fields only some types have
    version?: string;
    developer?: string;
    hosting?: 'unknown' | 'saas' | 'onPremise';
    websiteUrl?: string;
    engine?: string;
    ip?: string;
    externalOrganisation?: string;
    owner?: string;
    kind?: 'unknown' | 'system' | 'database' | 'file' | 'organisation';
    fileType?: 'excel' | 'csv' | 'word' | 'pdf' | 'other';
}

interface ResourceWithInformation {
    resource: StoredResource;
    informationFields: InformationField[];
    informationObjects: InformationObject[];
}

interface DeleteResponse {
    resourceId: string;
    removedIds: string[];
    viewNodeId?: string;
    viewNodeIds: string[];
}

export type Kind = 'field' | 'object';

export const useResourceStore = defineStore('resource', () => {
    const resources = ref<StoredResource[]>([]);

    const toast = useToast();

    function getResource(id: string) {
        return resources.value.find(resource => resource.id === id);
    }

    function getChildren(parentId: string) {
        return resources.value.filter(resource => resource.parentId === parentId);
    }

    function getSlot(resource: StoredResource | undefined, slot: Slot): SlotInformation {
        return resource?.information?.[slot] ?? { fieldIds: [], objectIds: [] };
    }

    // Fields first, so a resource never references a field that is not in the store yet
    function setInformation(informationFields: InformationField[], informationObjects: InformationObject[]) {
        useInformationFieldStore().setInformationFields(informationFields);
        useInformationObjectStore().setInformationObjects(informationObjects);
    }

    function setResource(resource: StoredResource) {
        const existing = getResource(resource.id);
        if (existing) Object.assign(existing, resource);
        else resources.value.push(resource);
    }

    function apply(data: ResourceWithInformation) {
        setInformation(data.informationFields, data.informationObjects);
        setResource(data.resource);
        return data.resource;
    }

    function showError(error: any, fallback: string) {
        toast.add({
            severity: 'warn',
            summary: error.response?.data?.message ?? error.response?.data?.error ?? fallback,
            life: 3000
        });
    }

    // Many parts of the app ask for the resources at the same time: they share one request
    let fetching: Promise<void> | undefined;

    function fetchResources() {
        fetching ??= (async () => {
            try {
                const res = await api.get<{ resources: StoredResource[], informationFields: InformationField[], informationObjects: InformationObject[] }>('/resources');
                setInformation(res.data.informationFields, res.data.informationObjects);
                resources.value = res.data.resources;

                // Resources that were removed with another one no longer have a node on the canvas
                const viewStore = useViewStore();
                const resourceIds = new Set(resources.value.map(resource => resource.id));
                viewStore.viewNodes
                    .filter(viewNode => !resourceIds.has(viewNode.entityId))
                    .forEach(viewNode => viewStore.removeViewNode(viewNode.id));
            }
            finally {
                fetching = undefined;
            }
        })();
        return fetching;
    }

    // Returns the new resource, or undefined when it could not be made
    async function createResource(type: StoredResourceType, name: string, extra: { parentId?: string, fileType?: StoredResource['fileType'] } = {}) {
        const viewStore = useViewStore();
        try {
            const res = await api.post<{ resource: StoredResource, viewNode: any }>('/resources', {
                type,
                name,
                ...extra,
                viewId: viewStore.currentViewId
            });
            setResource(res.data.resource);
            viewStore.addViewNode(res.data.viewNode);
            return res.data.resource;
        }
        catch (error: any) {
            showError(error, 'Could not add it');
            return undefined;
        }
    }

    async function updateResource(id: string, patch: Partial<StoredResource>) {
        try {
            const res = await api.patch<ResourceWithInformation>(`/resources/${id}`, patch);
            return apply(res.data);
        }
        catch (error: any) {
            showError(error, 'Could not change it');
            return undefined;
        }
    }

    // Moves the resource into another one, or out of it (null)
    async function setParent(id: string, parentId: string | null) {
        try {
            const res = await api.patch<StoredResource>(`/resources/${id}/parent`, { parentId });
            setResource(res.data);
        }
        catch (error: any) {
            showError(error, 'Could not move it');
        }
    }

    // What is inside the resource goes with it; undefined when it could not be removed, e.g. because it is still connected
    async function deleteResource(id: string) {
        try {
            const res = await api.delete<DeleteResponse>(`/resources/${id}`);
            const removedIds = new Set(res.data.removedIds);
            resources.value = resources.value.filter(resource => !removedIds.has(resource.id));
            const viewStore = useViewStore();
            res.data.viewNodeIds.forEach(viewNodeId => viewStore.removeViewNode(viewNodeId));
            return res.data;
        }
        catch (error: any) {
            showError(error, 'Could not delete it');
            return undefined;
        }
    }

    function getInformationPath(id: string, slot: Slot, kind: Kind) {
        return `/resources/${id}/information/${slot}/${kind === 'field' ? 'fields' : 'objects'}`;
    }

    // A new field or object, or an existing one. One that comes from another resource also gets the relation from there
    async function addInformation(id: string, slot: Slot, kind: Kind, information: object) {
        try {
            const res = await api.post<ResourceWithInformation>(getInformationPath(id, slot, kind), kind === 'field'
                ? { informationField: information }
                : { informationObject: information });
            apply(res.data);
            if ('sourceResourceId' in information) await useInformationRelationStore().fetchInformationRelations();
        }
        catch (error: any) {
            showError(error, 'Could not add the information');
        }
    }

    // What a resource no longer holds, it no longer receives or sends on from there
    async function removeInformation(id: string, slot: Slot, kind: Kind, informationId: string) {
        try {
            const res = await api.delete<ResourceWithInformation>(`${getInformationPath(id, slot, kind)}/${informationId}`);
            apply(res.data);
            await useInformationRelationStore().fetchInformationRelations();
        }
        catch (error: any) {
            showError(error, 'Could not remove the information');
        }
    }

    return {
        resources,
        getResource,
        getChildren,
        getSlot,
        setResource,
        fetchResources,
        createResource,
        updateResource,
        setParent,
        deleteResource,
        addInformation,
        removeInformation
    };
});
