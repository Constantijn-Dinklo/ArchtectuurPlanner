<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { Select } from 'primevue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useApiStore } from '../../stores/api.store';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useConnectionStore } from '../../stores/connection.store';
    import { usePartService } from '../../services/part.service';
    import { useInformationSourceService } from '../../services/informationSource.service';
    import type { PartCreator, PartOption, PartSpec } from '../../services/connectionParts.service';
    import { getConnectionKindInfo } from '../../types/connection.types';
    import { CONNECTION_END_TYPES, FILE_TYPES, type FileType } from '../../types/resource.type';
    import type { ConnectionEnd, ConnectionEndTarget, InformationOption } from '../../types/connectionEnd.types';
    import type { PickGroup, PickNode, Picked, TreeItem } from '../../types/informationTree.types';
    import ExpandableDetailRow from './ExpandableDetailRow.vue';
    import InformationEditor from './InformationEditor.vue';

    // What something is connected to, as a detail section, in three levels:
    // 1. a row per connected resource
    // 2. inside it a row per part: a table of a database, a file of a file location, an api or a way information goes
    // 3. inside a part the information that goes through it
    // It does not know what it is used for: the parent gives the ends, what the parts of a resource are and what
    // information can go on them, and saves what is emitted. An end of the resource itself (no part) only says the two
    // are connected
    const props = withDefaults(defineProps<{
        title: string;
        addPlaceholder: string;
        emptyText: string;
        // Shown on a part without information
        informationEmptyText: string;
        ends: ConnectionEnd[];
        // What the parts of a connected resource are; ends are the parts it has
        getPartSpec: (resourceId: string, ends: ConnectionEnd[]) => PartSpec;
        // What can be picked to go through a part
        getPickNodes: (end: ConnectionEnd) => PickNode[];
        pickEmpty?: string;
        // The title of what can be picked, next to an extra group
        pickTitle?: string;
        // A group of its own in the picker of a part, picked for something else
        getExtraGroup?: (end: ConnectionEnd) => PickGroup | undefined;
        // Sends what was picked for a part (SendPicked)
        sendPicked: (end: ConnectionEnd, picked: Picked[], pickedExtra: Picked[]) => Promise<boolean>;
        // The resource itself, which cannot be picked
        excludeResourceId?: string;
    }>(), {
        pickEmpty: undefined,
        pickTitle: undefined,
        getExtraGroup: undefined,
        excludeResourceId: undefined
    });

    const emit = defineEmits<{
        connect: [target: ConnectionEndTarget];
        // resourceId: the connected resource, with every part of it
        disconnect: [resourceId: string];
        // index: the position of the end in ends
        removeEnd: [index: number];
        remove: [index: number, item: TreeItem<string[]>];
    }>();

    const apiStore = useApiStore();
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();
    const partService = usePartService();
    const informationSourceService = useInformationSourceService();


    // <-- Level 1 and 2: connected resources and their parts -->
    interface Part {
        // The position of the end in ends
        index: number;
        end: ConnectionEnd;
        label: string;
        icon: string;
    }

    interface ConnectedResource {
        id: string;
        label: string;
        icon: string;
        parts: Part[];
        spec: PartSpec;
    }

    // The resource a part belongs to: a table to its database, a file to its file location
    function getRowId(end: ConnectionEnd) {
        return partService.getContainerId(end.resourceId) ?? end.resourceId;
    }

    // How a part is shown, or undefined for an end of the resource itself
    function describePart(end: ConnectionEnd): Omit<Part, 'index' | 'end'> | undefined {
        const connection = connectionStore.getConnection(end.connectionId);
        // An api connection shows only its url: the icon already says it is an api
        if (connection?.kind === 'api') {
            const url = apiStore.getApi(connection.apiId)?.url ?? 'Unknown API';
            return { label: connection.description ? `${url}: ${connection.description}` : url, icon: getConnectionKindInfo('api').icon };
        }
        if (connection) return { label: informationSourceService.describeConnection(connection), icon: getConnectionKindInfo(connection.kind).icon };
        if (end.apiId) return { label: apiStore.getApi(end.apiId)?.url ?? 'Unknown API', icon: 'pi pi-globe' };
        // A table or file inside the connected resource
        if (partService.getContainerId(end.resourceId)) {
            const part = partService.getPart(end.resourceId);
            return { label: part?.name ?? 'Unknown', icon: part?.icon ?? 'pi pi-box' };
        }
        return undefined;
    }

    const connectedResources = computed<ConnectedResource[]>(() => {
        const partsById = new Map<string, Part[]>();
        props.ends.forEach((end, index) => {
            const parts = partsById.get(getRowId(end)) ?? [];
            const part = describePart(end);
            if (part) parts.push({ index, end, ...part });
            partsById.set(getRowId(end), parts);
        });

        return [...partsById].map(([id, parts]) => {
            const part = partService.getPart(id);
            return {
                id,
                label: part ? partService.getPartLabel(id) : 'Unknown resource',
                icon: part?.icon ?? 'pi pi-box',
                parts,
                spec: props.getPartSpec(id, parts.map(part => part.end))
            };
        });
    });

    // Stays the same when other parts come or go, so an open picker never ends up at another part
    function getPartKey({ resourceId, connectionId }: ConnectionEnd) {
        return `${resourceId}:${connectionId ?? ''}`;
    }

    function informationCount(end: ConnectionEnd) {
        return end.items.length;
    }

    function resourceCount(connected: ConnectedResource) {
        return connected.parts.reduce((count, part) => count + informationCount(part.end), 0);
    }

    // <-- Connecting to a resource: what the type table says a connection can end at -->
    const resourceOptions = computed(() =>
        resourceStore.getByType(...CONNECTION_END_TYPES)
            .map(resource => ({ id: resource.id, label: resourceStore.getLabel(resource.id) }))
            .filter(option => option.id !== props.excludeResourceId)
            .sort((a, b) => a.label.localeCompare(b.label))
    );

    // <-- A new part -->
    const newPartNames = ref<Record<string, string>>({});
    const newFileType = ref<FileType>('excel');

    async function createPart(resourceId: string, creator: PartCreator) {
        const name = newPartNames.value[resourceId]?.trim();
        if (!name) return;
        newPartNames.value[resourceId] = '';
        const target = await creator.create(name, newFileType.value);
        if (target) emit('connect', target);
    }
</script>

<template>
    <section v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ title }}</span>
            <span class="detail-count">{{ connectedResources.length }}</span>
        </div>

        <div v-if="!connectedResources.length" class="detail-empty">{{ emptyText }}</div>

        <!-- 1. A connected resource -->
        <ExpandableDetailRow
            v-for="connected in connectedResources"
            :key="connected.id"
            :icon="connected.icon"
            :label="connected.label"
            :count="resourceCount(connected)"
            remove-title="Remove this connection"
            @remove="emit('disconnect', connected.id)"
        >
            <div v-if="!connected.parts.length" class="detail-empty">{{ connected.spec.emptyText }}</div>

            <!-- 2. A part of it -->
            <ExpandableDetailRow
                v-for="part in connected.parts"
                :key="getPartKey(part.end)"
                :icon="part.icon"
                :label="part.label"
                :count="informationCount(part.end)"
                :remove-title="connected.spec.removeTitle"
                @remove="emit('removeEnd', part.index)"
            >
                <!-- E.g. how a connection works, given by the parent -->
                <slot name="part-settings" :end="part.end" />

                <!-- 3. What goes through it -->
                <InformationEditor
                    :items="part.end.items"
                    :nodes="getPickNodes(part.end)"
                    :empty-text="informationEmptyText"
                    :pick-empty="pickEmpty"
                    :pick-title="pickTitle"
                    :extra="getExtraGroup?.(part.end)"
                    :remove-title="item => item.data.length ? 'Remove: this no longer goes through it' : undefined"
                    :send="(picked, pickedExtra) => sendPicked(part.end, picked, pickedExtra)"
                    @remove="item => emit('remove', part.index, item)"
                />
            </ExpandableDetailRow>

            <!-- Picking another part, with one or more dropdowns side by side -->
            <div class="part-pickers">
                <Select
                    v-for="picker in connected.spec.pickers"
                    :key="picker.placeholder"
                    :model-value="undefined"
                    :options="picker.options"
                    option-label="label"
                    option-disabled="disabled"
                    :placeholder="picker.placeholder"
                    :filter="!!picker.filterPlaceholder"
                    :filter-placeholder="picker.filterPlaceholder"
                    :empty-message="picker.emptyMessage"
                    size="small"
                    class="detail-prime-select"
                    @change="event => event.value && emit('connect', (event.value as PartOption).target)"
                />
            </div>

            <!-- Making a new part -->
            <div v-if="connected.spec.creator" class="detail-add-row">
                <input
                    v-model="newPartNames[connected.id]"
                    type="text"
                    class="detail-input"
                    :placeholder="connected.spec.creator.placeholder"
                    @keyup.enter="createPart(connected.id, connected.spec.creator)"
                />
                <select
                    v-if="connected.spec.creator.withFileType"
                    v-model="newFileType"
                    class="detail-select file-type-select"
                    title="File type"
                >
                    <option v-for="option in FILE_TYPES" :key="option.fileType" :value="option.fileType">
                        {{ option.label }}
                    </option>
                </select>
                <button
                    type="button"
                    class="detail-add-button"
                    :title="connected.spec.creator.title"
                    :disabled="!newPartNames[connected.id]?.trim()"
                    @click="createPart(connected.id, connected.spec.creator)"
                >
                    <i class="pi pi-plus" />
                </button>
            </div>
        </ExpandableDetailRow>

        <Select
            :model-value="undefined"
            :options="resourceOptions"
            option-label="label"
            :option-disabled="(option: InformationOption) => connectedResources.some(connected => connected.id === option.id)"
            :placeholder="addPlaceholder"
            filter
            filter-placeholder="Search resource"
            size="small"
            class="detail-prime-select"
            @change="event => event.value && emit('connect', { resourceId: event.value.id })"
        />
    </section>
</template>

<style scoped>
.file-type-select {
    flex: 0 0 auto;
    width: auto;
}

/* Side by side, like the object and field pickers */
.part-pickers {
    display: flex;
    gap: 4px;
}

.part-pickers :deep(.detail-prime-select.p-select) {
    flex: 1;
    min-width: 0;
}
</style>
