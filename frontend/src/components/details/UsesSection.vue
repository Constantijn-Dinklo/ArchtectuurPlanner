<script setup lang="ts">
    import { computed } from 'vue';
    import { Select } from 'primevue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService, type InformationKind } from '../../services/dataSectionInformation.service';
    import { findDataSection, getParentDataSections, type Entry } from '../../types/resource.type';
    import type { InformationOption } from '../../types/connectionEnd.types';
    import InformationRows from './InformationRows.vue';
    import { useFlowRepairService } from '../../services/flowRepair.service';

    // What an endpoint uses: information of its parent (what an application outputs), each with a flow from there.
    // The endpoint is part of its parent, so that flow needs no connection. What no flow brings anymore stays, with
    // a warning
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));
    const parent = computed(() => resourceStore.getParent(props.resourceId));

    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'uses') : undefined);
    const count = computed(() => resourceStore.getEntries(props.resourceId, 'uses').length);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'uses'));

    // The data section of the parent it uses from, from the type table: the output of an application
    const parentDataSection = computed(() =>
        resource.value && parent.value ? getParentDataSections(parent.value.type, resource.value.type, 'uses')[0] : undefined
    );

    // What can be used: what the parent holds there, also a single field out of an object
    const usable = computed(() => {
        if (!parent.value || !parentDataSection.value) return { fields: [], objects: [] };
        const from = { resourceId: parent.value.id, dataSection: parentDataSection.value };
        const getOptions = (kind: InformationKind) =>
            dataSectionInformationService.getSourceOptions(from, { resourceId: props.resourceId, dataSection: 'uses' }, kind);
        return { fields: getOptions('field'), objects: getOptions('object') };
    });

    const emptyText = computed(() => `${parent.value?.name ?? 'Its application'} has no ${parentDataSection.value ?? 'information'} to use yet`);

    function hintOf(entry: Entry) {
        return dataSectionInformationService.getEntryHint(props.resourceId, 'uses', entry.kind, entry.informationId, entry.entryId);
    }

    // Using it gets a flow from the data section of the parent
    function use(kind: InformationKind, option: InformationOption | undefined) {
        if (!option || !parent.value || !parentDataSection.value) return;
        const source = { source: { resourceId: parent.value.id, dataSection: parentDataSection.value, entryId: option.entryId } };
        resourceStore.addInformation(props.resourceId, 'uses', kind, kind === 'field'
            ? { informationFieldId: option.id, ...source }
            : { informationObjectId: option.id, ...source });
    }

    function remove(entry: Entry) {
        resourceStore.removeInformation(props.resourceId, 'uses', entry.entryId);
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">From {{ parent?.name ?? 'its application' }}</div>
        <InformationRows
            :entries="information.arrived"
            :flow-of="dataSectionInformationService.getArrivingFlow"
            :hint-of="hintOf"
            empty="Nothing used yet"
            removable
            @remove="remove"
        />
        <div class="information-pickers">
            <Select
                v-if="!section?.onlyFields"
                :model-value="undefined"
                :options="usable.objects"
                option-label="label"
                option-disabled="disabled"
                placeholder="+ Object"
                filter
                filter-placeholder="Search object"
                :empty-message="emptyText"
                size="small"
                class="detail-prime-select"
                @change="event => use('object', event.value)"
            />
            <Select
                :model-value="undefined"
                :options="usable.fields"
                option-label="label"
                option-disabled="disabled"
                placeholder="+ Field"
                filter
                filter-placeholder="Search field"
                :empty-message="emptyText"
                size="small"
                class="detail-prime-select"
                @change="event => use('field', event.value)"
            />
        </div>

        <template v-if="information.withoutFlow.length">
            <div class="detail-subtitle">Without a flow</div>
            <InformationRows
                :entries="information.withoutFlow"
                :repairs-of="entry => flowRepairService.getRepairs(resourceId, 'uses', entry)"
                @repair="(entry, chosen) => flowRepairService.repair(resourceId, 'uses', entry, chosen)"
                :note-of="entry => dataSectionInformationService.getMissingFlowNote(resourceId, entry)"
                :hint-of="hintOf"
                removable
                @remove="remove"
            />
        </template>
    </section>
</template>

<style scoped>
.information-pickers {
    display: flex;
    gap: 6px;
    margin: 4px 0;
}

.information-pickers > * {
    flex: 1;
    min-width: 0;
}
</style>
