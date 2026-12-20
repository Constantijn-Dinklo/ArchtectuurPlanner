<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import type { RowNote } from '../../services/dataSectionInformation.service';
    import type { Entry } from '../../types/resource.type';
    import type { InformationFlow } from '../../stores/information/informationFlow.store';
    import ViaConnection from './ViaConnection.vue';
    import { Select } from 'primevue';
    import type { FlowRepair } from '../../services/flowRepair.service';

    // A list of fields and objects as rows, used by the input, output and contains sections. An object can be opened
    // to see its fields; they are changed in data management, not here
    const props = withDefaults(defineProps<{
        entries: Entry[];
        empty?: string;
        // The flow it came through: a flow through a connection shows that connection
        flowOf?: (entry: Entry) => InformationFlow | undefined;
        noteOf?: (entry: Entry) => RowNote | undefined;
        // Where information without a flow can be linked from again
        repairsOf?: (entry: Entry) => FlowRepair[];
        // Tells information apart that is there more than once
        hintOf?: (entry: Entry) => string | undefined;
        removable?: boolean;
    }>(), {
        empty: '',
        flowOf: undefined,
        noteOf: undefined,
        repairsOf: undefined,
        hintOf: undefined,
        removable: false
    });

    const emit = defineEmits<{
        remove: [entry: Entry];
        repair: [entry: Entry, repair: FlowRepair];
    }>();

    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();

    function getFieldName(id: string) {
        return informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field';
    }

    function describe(entry: Entry): { name: string, fieldNames: string[] } {
        if (entry.kind === 'field') return { name: getFieldName(entry.informationId), fieldNames: [] };
        const informationObject = informationObjectStore.getInformationObject(entry.informationId);
        return {
            name: informationObject?.objectName ?? 'Unknown object',
            fieldNames: (informationObject?.informationFieldIds ?? []).map(getFieldName)
        };
    }

    // A row per entry, objects first
    const rows = computed(() => [
        ...props.entries.filter(entry => entry.kind === 'object'),
        ...props.entries.filter(entry => entry.kind === 'field')
    ].map(entry => ({
        ...describe(entry),
        entry,
        kind: entry.kind,
        id: entry.entryId,
        flow: props.flowOf?.(entry),
        note: props.noteOf?.(entry),
        hint: props.hintOf?.(entry),
        repairs: props.repairsOf?.(entry) ?? []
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

    <template v-for="row in rows" :key="row.id">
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

            <span class="detail-row-name">
                {{ row.name }}
                <span v-if="row.hint" class="entry-hint">{{ row.hint }}</span>
            </span>

            <ViaConnection v-if="row.flow?.connectionId" :flow="row.flow" @click.stop />

            <button
                v-if="row.repairs.length === 1"
                type="button"
                class="repair-button"
                :title="`Link it again from ${row.repairs[0]!.label}`"
                @click.stop="emit('repair', row.entry, row.repairs[0]!)"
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
                @change="event => event.value && emit('repair', row.entry, event.value)"
            />

            <span v-if="row.kind === 'object'" class="detail-count">{{ row.fieldNames.length }}</span>

            <button
                v-if="removable"
                type="button"
                class="detail-delete-button"
                title="Remove"
                @click.stop="emit('remove', row.entry)"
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
.entry-hint {
    margin-left: 4px;

    color: #94a3b8;
    font-size: 11px;
}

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
