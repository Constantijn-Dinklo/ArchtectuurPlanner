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

    const props = withDefaults(defineProps<{
        title: string;
        addPlaceholder: string;
        emptyText: string;
        informationEmptyText: string;
        ends: ConnectionEnd[];
        getPartSpec: (resourceId: string, ends: ConnectionEnd[]) => PartSpec;
        getPickNodes: (end: ConnectionEnd) => PickNode[];
        pickEmpty?: string;
        // Only shown next to an extra group
        pickTitle?: string;
        // A second group in the picker: what is already here that nothing brings
        getExtraGroup?: (end: ConnectionEnd) => PickGroup | undefined;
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
        connect: [otherEnd: ConnectionEndTarget];
        disconnect: [resourceId: string];
        // index is the position in ends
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
        // The position in ends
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

    function getRowId(end: ConnectionEnd) {
        return partService.getContainerId(end.resourceId) ?? end.resourceId;
    }

    function describePart(end: ConnectionEnd): Omit<Part, 'index' | 'end'> | undefined {
        const connection = connectionStore.getConnection(end.connectionId);
        if (connection?.kind === 'api') {
            const url = apiStore.getApi(connection.apiId)?.url ?? 'Unknown API';
            return { label: connection.description ? `${url}: ${connection.description}` : url, icon: getConnectionKindInfo('api').icon };
        }
        if (connection) return { label: informationSourceService.describeConnection(connection), icon: getConnectionKindInfo(connection.kind).icon };
        if (end.apiId) return { label: apiStore.getApi(end.apiId)?.url ?? 'Unknown API', icon: 'pi pi-globe' };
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
        const otherEnd = await creator.create(name, newFileType.value);
        if (otherEnd) emit('connect', otherEnd);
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

            <!-- 2. A part of it. By its own key, not its index: an open picker never ends up at another part -->
            <ExpandableDetailRow
                v-for="part in connected.parts"
                :key="part.end.key"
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
                    @change="event => event.value && emit('connect', (event.value as PartOption).otherEnd)"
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
