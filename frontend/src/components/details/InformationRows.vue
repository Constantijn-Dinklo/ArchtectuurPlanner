<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import type { InformationKind, RowNote, SlotRelation } from '../../services/slotInformation.service';
    import ViaConnection from './ViaConnection.vue';

    // A list of fields and objects as rows, used by the input, output and contains sections. An object can be opened
    // to see its fields; they are changed in data management, not here
    const props = withDefaults(defineProps<{
        fieldIds: string[];
        objectIds: string[];
        empty?: string;
        // The relation it came through: a relation through a connection shows that connection
        relationOf?: (kind: InformationKind, id: string) => SlotRelation | undefined;
        noteOf?: (kind: InformationKind, id: string) => RowNote | undefined;
        removable?: boolean;
    }>(), {
        empty: '',
        relationOf: undefined,
        noteOf: undefined,
        removable: false
    });

    const emit = defineEmits<{
        remove: [kind: InformationKind, id: string];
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
        relation: props.relationOf?.(row.kind, row.id),
        note: props.noteOf?.(row.kind, row.id)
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
            <span v-else-if="row.relation" class="arrived-icon">↳</span>

            <span class="detail-row-name">{{ row.name }}</span>

            <ViaConnection v-if="row.relation?.connectionId" :relation="row.relation" @click.stop />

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
