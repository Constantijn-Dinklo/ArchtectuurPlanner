import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useToast } from "primevue";
import api from "../../helpers/axios";
import { mergeById, shareRequest, updateInPlace } from "../../helpers/mergeById";
import type { InformationField } from "../../types/informationField.type";
import type { InformationObject } from "../../types/informationObject.type";
import type { Entry, InformationItem, Kind, Resource, ResourceType, DataSection, DataSectionInformation } from "../../types/resource.type";
import { useInformationFieldStore } from "../information/informationField.store";
import { useInformationObjectStore } from "../information/informationObject.store";
import { useViewStore } from "../canvas/view.store";
import { refreshAfterChange, refreshAfterDelete } from "../../services/refresh";

interface ResourceWithInformation {
    resource: Resource;
    informationFields: InformationField[];
    informationObjects: InformationObject[];
}

interface DeleteResponse {
    resourceId: string;
    removedIds: string[];
    viewNodeId?: string;
    viewNodeIds: string[];
}

const NO_ENTRIES: Entry[] = [];

export const useResourceStore = defineStore('resource', () => {
    const resources = ref<Resource[]>([]);

    const toast = useToast();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();

    // <-- Looking up -->
    const byId = computed(() => new Map(resources.value.map(resource => [resource.id, resource])));

    const byParent = computed(() => {
        const map = new Map<string, Resource[]>();
        for (const resource of resources.value) {
            if (!resource.parentId) continue;
            const children = map.get(resource.parentId);
            if (children) children.push(resource);
            else map.set(resource.parentId, [resource]);
        }
        return map;
    });

    const byType = computed(() => {
        const map = new Map<ResourceType, Resource[]>();
        for (const resource of resources.value) {
            const ofType = map.get(resource.type);
            if (ofType) ofType.push(resource);
            else map.set(resource.type, [resource]);
        }
        return map;
    });

    const entryById = computed(() => new Map(
        resources.value.flatMap(resource => Object.values(resource.information ?? {}).flat()).map(entry => [entry.entryId, entry])
    ));

    const entriesByParent = computed(() => {
        const map = new Map<string, Entry[]>();
        for (const entry of entryById.value.values()) {
            if (!entry.parentEntryId) continue;
            const children = map.get(entry.parentEntryId);
            if (children) children.push(entry);
            else map.set(entry.parentEntryId, [entry]);
        }
        return map;
    });

    function getResource(id: string | null | undefined) {
        return id ? byId.value.get(id) : undefined;
    }

    function getParent(id: string | null | undefined) {
        return getResource(getResource(id)?.parentId);
    }

    function getChildren(parentId: string, type?: ResourceType): Resource[] {
        const children = byParent.value.get(parentId) ?? [];
        return type ? children.filter(child => child.type === type) : children;
    }

    function getByType(...types: ResourceType[]): Resource[] {
        if (types.length === 1) return byType.value.get(types[0]!) ?? [];
        return types.flatMap(type => byType.value.get(type) ?? []);
    }

    function getEntry(entryId: string | null | undefined) {
        return entryId ? entryById.value.get(entryId) : undefined;
    }

    function getChildEntries(entryId: string): Entry[] {
        return entriesByParent.value.get(entryId) ?? NO_ENTRIES;
    }

    function getEntriesWithin(entryId: string): Entry[] {
        return getChildEntries(entryId).flatMap(entry => [entry, ...getEntriesWithin(entry.entryId)]);
    }

    function getEntries(resource: Resource | string | undefined, dataSection: DataSection): Entry[] {
        const found = typeof resource === 'string' ? getResource(resource) : resource;
        return found?.information?.[dataSection] ?? NO_ENTRIES;
    }

    function getLooseEntries(resource: Resource | string | undefined, dataSection: DataSection): Entry[] {
        return getEntries(resource, dataSection).filter(entry => !entry.parentEntryId);
    }

    function getInformationName(kind: Kind, id: string) {
        return kind === 'field'
            ? informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field'
            : informationObjectStore.getInformationObject(id)?.objectName ?? 'Unknown object';
    }

    function toItems(entries: Entry[]): InformationItem[] {
        const byInformation = new Map<string, Entry[]>();
        for (const entry of entries) {
            const same = byInformation.get(entry.informationId);
            if (same) same.push(entry);
            else byInformation.set(entry.informationId, [entry]);
        }
        return [...byInformation.values()]
            .map(same => ({
                key: same[0]!.entryId,
                kind: same[0]!.kind,
                informationId: same[0]!.informationId,
                name: getInformationName(same[0]!.kind, same[0]!.informationId),
                entries: same,
                children: toItems(same.flatMap(entry => getChildEntries(entry.entryId)))
            }))
            .sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'));
    }

    function getInformationItems(resource: Resource | string | undefined, dataSection: DataSection): InformationItem[] {
        return toItems(getLooseEntries(resource, dataSection));
    }

    function getDataSection(resource: Resource | string | undefined, dataSection: DataSection): DataSectionInformation {
        const entries = getEntries(resource, dataSection);
        const getIds = (kind: Kind) => [...new Set(entries.filter(entry => entry.kind === kind).map(entry => entry.informationId))];
        return { fieldIds: getIds('field'), objectIds: getIds('object') };
    }

    function getDataSectionFields(resource: Resource | string | undefined, dataSection: DataSection): InformationField[] {
        return getDataSection(resource, dataSection).fieldIds
            .map(id => informationFieldStore.getInformationField(id))
            .filter(field => field !== undefined);
    }

    function getLabel(id: string) {
        const resource = getResource(id);
        if (!resource) return 'Unknown';
        const parent = getResource(resource.parentId);
        return resource.type === 'script' && parent ? `${resource.name} (on ${parent.name})` : resource.name;
    }

    // <-- Taking over what the backend sent -->

    // Fields first, so a resource never references a field that is not in the store yet
    function setInformation(informationFields: InformationField[], informationObjects: InformationObject[]) {
        informationFieldStore.setInformationFields(informationFields);
        informationObjectStore.setInformationObjects(informationObjects);
    }

    function setResource(resource: Resource) {
        const existing = getResource(resource.id);
        if (existing) updateInPlace(existing, resource);
        else resources.value = [...resources.value, resource];
        return getResource(resource.id)!;
    }

    function apply(data: ResourceWithInformation) {
        setInformation(data.informationFields, data.informationObjects);
        return setResource(data.resource);
    }

    function showError(error: any, fallback: string) {
        toast.add({
            severity: 'warn',
            summary: error.response?.data?.message ?? error.response?.data?.error ?? fallback,
            life: 3000
        });
    }

    const fetchResources = shareRequest(async () => {
        const res = await api.get<{ resources: Resource[], informationFields: InformationField[], informationObjects: InformationObject[] }>('/resources');
        setInformation(res.data.informationFields, res.data.informationObjects);
        resources.value = mergeById(resources.value, res.data.resources);

        const viewStore = useViewStore();
        viewStore.viewNodes
            .filter(viewNode => !byId.value.has(viewNode.entityId))
            .forEach(viewNode => viewStore.removeViewNode(viewNode.id));
    });

    // <-- Changing -->

    async function createResource(type: ResourceType, name: string, extra: { parentId?: string, fileType?: Resource['fileType'], endpointType?: Resource['endpointType'] } = {}) {
        const viewStore = useViewStore();
        try {
            const res = await api.post<{ resource: Resource, viewNode: any }>('/resources', {
                type,
                name,
                ...extra,
                viewId: viewStore.currentViewId
            });
            const resource = setResource(res.data.resource);
            viewStore.addViewNode(res.data.viewNode);
            return resource;
        }
        catch (error: any) {
            showError(error, 'Could not add it');
            return undefined;
        }
    }

    async function updateResource(id: string, patch: Partial<Omit<Resource, 'id' | 'type' | 'parentId' | 'information'>>) {
        try {
            const res = await api.patch<ResourceWithInformation>(`/resources/${id}`, patch);
            return apply(res.data);
        }
        catch (error: any) {
            showError(error, 'Could not change it');
            // What was typed on the screen goes back to what is stored
            await fetchResources();
            return undefined;
        }
    }

    async function setParent(id: string, parentId: string | null) {
        try {
            const res = await api.patch<Resource>(`/resources/${id}/parent`, { parentId });
            setResource(res.data);
            await refreshAfterChange();
        }
        catch (error: any) {
            showError(error, 'Could not move it');
        }
    }

    async function deleteResource(id: string) {
        try {
            const res = await api.delete<DeleteResponse>(`/resources/${id}`);
            const removedIds = new Set(res.data.removedIds);
            resources.value = resources.value.filter(resource => !removedIds.has(resource.id));
            const viewStore = useViewStore();
            res.data.viewNodeIds.forEach(viewNodeId => viewStore.removeViewNode(viewNodeId));
            await refreshAfterDelete();
            return res.data;
        }
        catch (error: any) {
            showError(error, 'Could not delete it');
            return undefined;
        }
    }

    async function addInformation(id: string, dataSection: DataSection, kind: Kind, information: object) {
        try {
            const res = await api.post<ResourceWithInformation>(`/resources/${id}/information/${dataSection}/${kind === 'field' ? 'fields' : 'objects'}`, kind === 'field'
                ? { informationField: information }
                : { informationObject: information });
            apply(res.data);
            await refreshAfterChange();
            return true;
        }
        catch (error: any) {
            showError(error, 'Could not add the information');
            return false;
        }
    }

    async function moveInformation(id: string, dataSection: DataSection, entryId: string, parentEntryId: string | null) {
        try {
            const res = await api.patch<ResourceWithInformation>(`/resources/${id}/information/${dataSection}/${entryId}`, { parentEntryId });
            apply(res.data);
            await refreshAfterChange();
        }
        catch (error: any) {
            showError(error, 'Could not move the information');
        }
    }

    async function removeInformation(id: string, dataSection: DataSection, entryId: string) {
        try {
            const res = await api.delete<ResourceWithInformation>(`/resources/${id}/information/${dataSection}/${entryId}`);
            apply(res.data);
            await refreshAfterChange();
        }
        catch (error: any) {
            showError(error, 'Could not remove the information');
        }
    }

    return {
        resources,
        getResource,
        getParent,
        getChildren,
        getByType,
        getEntry,
        getChildEntries,
        getEntriesWithin,
        getEntries,
        getLooseEntries,
        getInformationName,
        getInformationItems,
        getDataSection,
        getDataSectionFields,
        getLabel,
        setResource,
        fetchResources,
        createResource,
        updateResource,
        setParent,
        deleteResource,
        addInformation,
        moveInformation,
        removeInformation
    };
});
