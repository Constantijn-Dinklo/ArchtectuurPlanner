<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { Select } from 'primevue';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import { useDataSectionInformationService, type RowNote } from '../../services/dataSectionInformation.service';
    import { useFlowItemsService } from '../../services/flowItems.service';
    import { useFlowRepairService } from '../../services/flowRepair.service';
    import type { DataSection, Entry } from '../../types/resource.type';
    import type { InformationFieldToAdd, InformationObjectToAdd } from '../../types/connectionEnd.types';
    import NewInformationRow from './NewInformationRow.vue';
    import ViaConnection from './ViaConnection.vue';

    // Entries of a data section as rows. An object can be opened to see what is in it here, with the same rows, and to
    // change that: make something new in it, put something from the same data section in it, or take it out
    const props = withDefaults(defineProps<{
        resourceId: string;
        dataSection: DataSection;
        entries: Entry[];
        empty?: string;
        // What is wrong with an entry; by default that nothing brings it here
        noteOf?: (entry: Entry) => RowNote | undefined;
        removable?: boolean;
        // What a flow brings cannot be removed here, only where it is received
        keepArrived?: boolean;
        // What is in an object can be changed
        editable?: boolean;
        // The object these entries are in; undefined for what is loose in the data section
        parentEntry?: Entry;
    }>(), {
        empty: '',
        noteOf: undefined,
        removable: false,
        keepArrived: false,
        editable: false,
        parentEntry: undefined
    });

    const resourceStore = useResourceStore();
    const informationObjectStore = useInformationObjectStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();
    const { getCarryingFlow } = useFlowItemsService();

    function getName(entry: Entry) {
        return resourceStore.getInformationName(entry.kind, entry.informationId);
    }

    function getOwnNote(entry: Entry) {
        return props.noteOf ? props.noteOf(entry) : dataSectionInformationService.getMissingFlowNote(props.resourceId, entry);
    }

    // A warning about something in an object also shows on the object, so it is seen without opening it
    function getNote(entry: Entry): RowNote | undefined {
        const own = getOwnNote(entry);
        if (own?.tone === 'warning') return own;
        for (const child of resourceStore.getChildEntries(entry.entryId)) {
            const note = getNote(child);
            if (note?.tone === 'warning') return { text: `${getName(child)}: ${note.text}`, tone: 'warning' };
        }
        return own;
    }

    // A row per entry, objects first
    const rows = computed(() => [
        ...props.entries.filter(entry => entry.kind === 'object'),
        ...props.entries.filter(entry => entry.kind === 'field')
    ].map(entry => {
        const flow = dataSectionInformationService.getArrivingFlow(entry);
        return {
            entry,
            id: entry.entryId,
            kind: entry.kind,
            name: getName(entry),
            children: resourceStore.getChildEntries(entry.entryId),
            flow,
            // What came along in an object came the same way as the object
            viaFlow: flow?.connectionId && !getCarryingFlow(flow) ? flow : undefined,
            note: getNote(entry),
            // In an object, the object already says which one it is
            hint: props.parentEntry ? undefined : dataSectionInformationService.getEntryHint(props.resourceId, props.dataSection, entry),
            // Where information without a flow can be linked from again
            repairs: flow ? [] : flowRepairService.getRepairs(props.resourceId, props.dataSection, entry),
            removable: props.removable && !(props.keepArrived && flow)
        };
    }));

    const expanded = ref(new Set<string>());

    function toggle(id: string) {
        const next = new Set(expanded.value);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        expanded.value = next;
    }

    // What is loose in the data section can go in an object there, except the object itself, the one it is in, and an
    // object that has this one in it
    function getPutInOptions(object: Entry) {
        return resourceStore.getLooseEntries(props.resourceId, props.dataSection)
            .filter(entry => entry.entryId !== object.entryId && !(entry.kind === 'object' &&
                informationObjectStore.getContents([entry.informationId]).objectIds.has(object.informationId)
            ))
            .map(entry => {
                const name = entry.kind === 'object' ? `▱ ${getName(entry)}` : getName(entry);
                const hint = dataSectionInformationService.getEntryHint(props.resourceId, props.dataSection, entry);
                return { entryId: entry.entryId, label: hint ? `${name} (${hint})` : name };
            })
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    function putIn(object: Entry, entryId: string | undefined) {
        if (entryId) resourceStore.moveInformation(props.resourceId, props.dataSection, entryId, object.entryId);
    }

    // One level up: into the object around it, or loose
    function takeOut(entry: Entry) {
        resourceStore.moveInformation(props.resourceId, props.dataSection, entry.entryId, props.parentEntry?.parentEntryId ?? null);
    }

    function addNew(object: Entry, information: InformationFieldToAdd | InformationObjectToAdd) {
        const kind = 'fieldName' in information || 'informationFieldId' in information ? 'field' : 'object';
        resourceStore.addInformation(props.resourceId, props.dataSection, kind, { ...information, parentEntryId: object.entryId });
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

            <ViaConnection v-if="row.viaFlow" :flow="row.viaFlow" @click.stop />

            <button
                v-if="row.repairs.length === 1"
                type="button"
                class="repair-button"
                :title="`Link it again from ${row.repairs[0]!.label}`"
                @click.stop="flowRepairService.repair(resourceId, dataSection, row.entry, row.repairs[0]!)"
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
                @change="event => event.value && flowRepairService.repair(resourceId, dataSection, row.entry, event.value)"
            />

            <span v-if="row.kind === 'object'" class="detail-count">{{ row.children.length }}</span>

            <button
                v-if="editable && parentEntry"
                type="button"
                class="detail-delete-button"
                :title="`Take it out of ${getName(parentEntry)}`"
                @click.stop="takeOut(row.entry)"
            >
                <i class="pi pi-arrow-up-left take-out-icon" />
            </button>
            <button
                v-if="row.removable"
                type="button"
                class="detail-delete-button"
                :title="row.kind === 'object' ? 'Remove, with everything in it' : 'Remove'"
                @click.stop="resourceStore.removeInformation(resourceId, dataSection, row.id)"
            >
                ×
            </button>
        </div>

        <div v-if="row.kind === 'object' && expanded.has(row.id)" class="object-contents">
            <InformationRows
                :resource-id="resourceId"
                :data-section="dataSection"
                :entries="row.children"
                :note-of="noteOf"
                :removable="removable"
                :keep-arrived="keepArrived"
                :editable="editable"
                :parent-entry="row.entry"
                empty="Nothing in it yet"
            />
            <template v-if="editable">
                <Select
                    v-if="getPutInOptions(row.entry).length"
                    :model-value="undefined"
                    :options="getPutInOptions(row.entry)"
                    option-label="label"
                    :placeholder="`+ Put in ${row.name}`"
                    filter
                    filter-placeholder="Search"
                    size="small"
                    class="detail-prime-select"
                    @change="event => putIn(row.entry, event.value?.entryId)"
                />
                <NewInformationRow
                    :in-object="row.name"
                    @add-field="field => addNew(row.entry, field)"
                    @add-object="informationObject => addNew(row.entry, informationObject)"
                />
            </template>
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

.object-contents {
    margin: 0 0 4px 12px;
    padding-left: 8px;
    border-left: 1px solid #e2e8f0;
}

.take-out-icon {
    font-size: 9px;
}
</style>
