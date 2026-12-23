<script setup lang="ts">
    import { computed } from 'vue';
    import { Select } from 'primevue';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { useInformationNotesService } from '../../services/informationNotes.service';
    import { useFlowItemsService } from '../../services/flowItems.service';
    import { useFlowRepairService, type FlowRepair, type FlowSender } from '../../services/flowRepair.service';
    import type { InformationFlow } from '../../stores/information/informationFlow.store';
    import type { DataSection, Entry } from '../../types/resource.type';
    import type { RowNote, TreeItem } from '../../types/informationTree.types';
    import type { InformationFieldToAdd, InformationObjectToAdd } from '../../types/connectionEnd.types';
    import InformationTree from './InformationTree.vue';
    import NewInformationRow from './NewInformationRow.vue';
    import ViaConnection from './ViaConnection.vue';

    // Entries of a data section as a tree. An object can be opened to see what is in it here, and to change that: make
    // something new in it, put something from the same data section in it, or take it out
    const props = withDefaults(defineProps<{
        resourceId: string;
        dataSection: DataSection;
        entries: Entry[];
        empty?: string;
        // What is wrong with an entry; by default what the information notes say, the same as on the canvas
        noteOf?: (entry: Entry) => RowNote | undefined;
        removable?: boolean;
        // What a flow brings cannot be removed here, only where it is received
        keepArrived?: boolean;
        // What is in an object can be changed
        editable?: boolean;
    }>(), {
        empty: '',
        noteOf: undefined,
        removable: false,
        keepArrived: false,
        editable: false
    });

    // What a row needs to act on its entry
    interface Row {
        entry: Entry;
        // The flows that bring it here; more than one when it arrives from more than one place
        flows: InformationFlow[];
        // The flows through a connection that bring it here, except what came along in an object: that came the same way
        // as the object
        viaFlows: InformationFlow[];
        // Where information without a flow can come from: in two groups, without the empty one
        whereFrom: WhereFromGroup[];
    }

    // One option of "Where does it come from?": link it again from where it already is, or say it comes from a place that
    // does not have it yet
    type WhereFromOption = ({ type: 'repair' } & FlowRepair) | ({ type: 'sender' } & FlowSender);

    interface WhereFromGroup {
        label: string;
        items: WhereFromOption[];
    }

    const resourceStore = useResourceStore();
    const informationObjectStore = useInformationObjectStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const informationNotesService = useInformationNotesService();
    const flowRepairService = useFlowRepairService();
    const { getCarryingFlow } = useFlowItemsService();

    function getName(entry: Entry) {
        return resourceStore.getInformationName(entry.kind, entry.informationId);
    }

    function getNote(entry: Entry): RowNote | undefined {
        return props.noteOf ? props.noteOf(entry) : informationNotesService.getNote(props.resourceId, props.dataSection, entry);
    }

    function toItem(entry: Entry, inObject: boolean): TreeItem<Row> {
        const flows = dataSectionInformationService.getArrivingFlows(entry);
        return {
            key: entry.entryId,
            kind: entry.kind,
            label: getName(entry),
            // In an object, the object already says which one it is
            hint: inObject ? undefined : dataSectionInformationService.getEntryHint(props.resourceId, props.dataSection, entry),
            note: getNote(entry),
            marker: flows.length ? '↳' : undefined,
            children: resourceStore.getChildEntries(entry.entryId).map(child => toItem(child, true)),
            data: {
                entry,
                flows,
                viaFlows: flows.filter(flow => flow.connectionId && !getCarryingFlow(flow)),
                whereFrom: flows.length ? [] : getWhereFrom(entry)
            }
        };
    }

    function getWhereFrom(entry: Entry): WhereFromGroup[] {
        const { repairs, senders } = flowRepairService.getWhereFrom(props.resourceId, props.dataSection, entry);
        return [
            { label: 'Already has it', items: repairs.map(repair => ({ type: 'repair' as const, ...repair })) },
            { label: 'Could send it', items: senders.map(sender => ({ type: 'sender' as const, ...sender })) }
        ].filter(group => group.items.length);
    }

    // Picking an option never happens by itself: it is always a choice in the dropdown, also when there is one
    function chooseWhereFrom(entry: Entry, chosen: WhereFromOption | undefined) {
        if (chosen?.type === 'repair') flowRepairService.repair(props.resourceId, props.dataSection, entry, chosen);
        else if (chosen?.type === 'sender') flowRepairService.comeFrom(props.resourceId, props.dataSection, entry, chosen);
    }

    const items = computed(() => props.entries.map(entry => toItem(entry, !!entry.parentEntryId)));

    function getRemoveTitle(item: TreeItem<Row>) {
        if (!props.removable || (props.keepArrived && item.data.flows.length)) return undefined;
        return item.kind === 'object' ? 'Remove, with everything in it' : 'Remove';
    }

    // What is loose in the data section can go in an object there, except the object itself and an object that has this
    // one in it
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
        resourceStore.moveInformation(props.resourceId, props.dataSection, entry.entryId, resourceStore.getEntry(entry.parentEntryId)?.parentEntryId ?? null);
    }

    function addNew(object: Entry, information: InformationFieldToAdd | InformationObjectToAdd) {
        const kind = 'fieldName' in information || 'informationFieldId' in information ? 'field' : 'object';
        resourceStore.addInformation(props.resourceId, props.dataSection, kind, { ...information, parentEntryId: object.entryId });
    }
</script>

<template>
    <InformationTree
        :items="items"
        :empty="empty"
        :remove-title="getRemoveTitle"
        @remove="item => resourceStore.removeInformation(resourceId, dataSection, item.data.entry.entryId)"
    >
        <template #extra="{ item }">
            <ViaConnection
                v-for="flow in item.data.viaFlows"
                :key="flow.id"
                :flow="flow"
                :show-sender="item.data.viaFlows.length > 1"
                @click.stop
            />

            <Select
                v-if="item.data.whereFrom.length"
                :model-value="undefined"
                :options="item.data.whereFrom"
                option-label="label"
                option-group-label="label"
                option-group-children="items"
                placeholder="Where does it come from?"
                size="small"
                class="repair-select"
                @click.stop
                @change="event => chooseWhereFrom(item.data.entry, event.value)"
            />
        </template>

        <template #actions="{ item }">
            <button
                v-if="editable && item.data.entry.parentEntryId"
                type="button"
                class="detail-delete-button"
                :title="`Take it out of ${getName(resourceStore.getEntry(item.data.entry.parentEntryId)!)}`"
                @click.stop="takeOut(item.data.entry)"
            >
                <i class="pi pi-arrow-up-left take-out-icon" />
            </button>
        </template>

        <template #inside="{ item }">
            <template v-if="editable">
                <Select
                    v-if="getPutInOptions(item.data.entry).length"
                    :model-value="undefined"
                    :options="getPutInOptions(item.data.entry)"
                    option-label="label"
                    :placeholder="`+ Put in ${item.label}`"
                    filter
                    filter-placeholder="Search"
                    size="small"
                    class="detail-prime-select"
                    @change="event => putIn(item.data.entry, event.value?.entryId)"
                />
                <NewInformationRow
                    :in-object="item.label"
                    @add-field="field => addNew(item.data.entry, field)"
                    @add-object="informationObject => addNew(item.data.entry, informationObject)"
                />
            </template>
        </template>
    </InformationTree>
</template>

<style scoped>
.repair-select {
    max-width: 45%;
    font-size: 10px;
}

.take-out-icon {
    font-size: 9px;
}
</style>
