<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import type { InformationKind, RowNote } from '../../services/dataSectionInformation.service';
    import type { InformationFlow } from '../../stores/information/informationFlow.store';
    import ViaConnection from './ViaConnection.vue';
    import { Select } from 'primevue';
    import type { FlowRepair } from '../../services/flowRepair.service';

    // A list of fields and objects as rows, used by the input, output and contains sections. An object can be opened
    // to see its fields; they are changed in data management, not here
    const props = withDefaults(defineProps<{
        fieldIds: string[];
        objectIds: string[];
        empty?: string;
        // The flow it came through: a flow through a connection shows that connection
        flowOf?: (kind: InformationKind, id: string) => InformationFlow | undefined;
        noteOf?: (kind: InformationKind, id: string) => RowNote | undefined;
        // Where information without a flow can be linked from again
        repairsOf?: (kind: InformationKind, id: string) => FlowRepair[];
        removable?: boolean;
    }>(), {
        empty: '',
        flowOf: undefined,
        noteOf: undefined,
        repairsOf: undefined,
        removable: false
    });

    const emit = defineEmits<{
        remove: [kind: InformationKind, id: string];
        repair: [kind: InformationKind, id: string, repair: FlowRepair];
    }>();

    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();

    const rows = computed(() => [
        ...props.objectIds.map(id => {
            const informationObject = informationObjectStore.getInformationObject(id);
            return {
                kind: 'object' as const,
                id,
                name: informationObject?.objectName ?? 'Unknown object',
                fieldNames: (informationObject?.informationFieldIds ?? [])
                    .map(fieldId => informationFieldStore.getInformationField(fieldId)?.fieldName ?? 'Unknown field')
            };
        }),
        ...props.fieldIds.map(id => ({
            kind: 'field' as const,
            id,
            name: informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field',
            fieldNames: []
        }))
    ].map(row => ({
        ...row,
        flow: props.flowOf?.(row.kind, row.id),
        note: props.noteOf?.(row.kind, row.id),
        repairs: props.repairsOf?.(row.kind, row.id) ?? []
    })));

    const expanded = ref(new Set<string>());

    function toggle(id: string) {
        const next = new Set(expanded.value);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        expanded.value = next;
    }
</script>

<template>
    <div v-if="!rows.length && empty" class="detail-empty">{{ empty }}</div>

    <template v-for="row in rows" :key="`${row.kind}:${row.id}`">
        <div
            class="detail-row information-row"
            :class="[row.note?.tone, { expandable: row.kind === 'object' }]"
            :title="row.note?.text"
            @click="row.kind === 'object' && toggle(row.id)"
        >
            <i
                v-if="row.kind === 'object'"
                class="pi pi-chevron-right expand-icon"
                :class="{ expanded: expanded.has(row.id) }"
            />
            <span v-if="row.kind === 'object'" class="object-icon">▱</span>
            <span v-else-if="row.flow" class="arrived-icon">↳</span>

            <span class="detail-row-name">{{ row.name }}</span>

            <ViaConnection v-if="row.flow?.connectionId" :flow="row.flow" @click.stop />

            <button
                v-if="row.repairs.length === 1"
                type="button"
                class="repair-button"
                :title="`Link it again from ${row.repairs[0]!.label}`"
                @click.stop="emit('repair', row.kind, row.id, row.repairs[0]!)"
            >
                <i class="pi pi-link" />
                {{ row.repairs[0]!.label }}
            </button>
            <Select
                v-else-if="row.repairs.length > 1"
                :model-value="undefined"
                :options="row.repairs"
                option-label="label"
                placeholder="Link from…"
                size="small"
                class="repair-select"
                @click.stop
                @change="event => event.value && emit('repair', row.kind, row.id, event.value)"
            />

            <span v-if="row.kind === 'object'" class="detail-count">{{ row.fieldNames.length }}</span>

            <button
                v-if="removable"
                type="button"
                class="detail-delete-button"
                title="Remove"
                @click.stop="emit('remove', row.kind, row.id)"
            >
                ×
            </button>
        </div>

        <div v-if="row.kind === 'object' && expanded.has(row.id)" class="object-fields">
            <div v-if="!row.fieldNames.length" class="detail-empty">No fields</div>
            <div v-for="(fieldName, index) in row.fieldNames" :key="index" class="object-field">{{ fieldName }}</div>
        </div>
    </template>
</template>

<style scoped>
.information-row.expandable {
    cursor: pointer;
}

.information-row.warning .detail-row-name {
    color: #dc2626;
}

.information-row.unused .detail-row-name {
    color: #94a3b8;
}

.repair-button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 50%;
    overflow: hidden;

    padding: 1px 6px;
    border: 1px solid #bfdbfe;
    border-radius: 999px;
    background: #eff6ff;

    color: #1d4ed8;
    font-size: 10px;
    white-space: nowrap;
    text-overflow: ellipsis;
    cursor: pointer;
}

.repair-button:hover {
    background: #dbeafe;
}

.repair-button .pi {
    font-size: 9px;
}

.repair-select {
    max-width: 45%;
    font-size: 10px;
}

.expand-icon {
    color: #94a3b8;
    font-size: 9px;
    transition: transform 0.15s ease;
}

.expand-icon.expanded {
    transform: rotate(90deg);
}

.object-icon,
.arrived-icon {
    color: #94a3b8;
}

.object-fields {
    margin: 0 0 4px 22px;
    padding-left: 8px;
    border-left: 1px solid #e2e8f0;
}

.object-field {
    padding: 2px 0;
    color: #64748b;
    font-size: 11px;
}
</style>
