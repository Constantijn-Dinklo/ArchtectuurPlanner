<script setup lang="ts">
    import { computed } from 'vue';
    import { Select } from 'primevue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useOutputUsageService } from '../../services/outputUsage.service';
    import { useDataSectionInformationService, type InformationKind, type RowNote } from '../../services/dataSectionInformation.service';
    import { findDataSection, type Entry } from '../../types/resource.type';
    import type { InformationOption } from '../../types/connectionEnd.types';
    import InformationRows from './InformationRows.vue';
    import { useFlowRepairService } from '../../services/flowRepair.service';
    import NewInformationRow from './NewInformationRow.vue';

    // What a resource puts out: what it forwards from its input (a flow inside the resource), and new information
    // it makes itself. Where it goes is chosen under Sends to (Writes to for a script)
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const outputUsageService = useOutputUsageService();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    // The output of the resource, as its type table describes it: its label, and whether it only holds fields
    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'output') : undefined);
    const count = computed(() => resourceStore.getEntries(props.resourceId, 'output').length);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'output'));

    // What can be forwarded: what comes into the input, also a single field out of an object
    const forwardable = computed(() => {
        const getOptions = (kind: InformationKind) => dataSectionInformationService.getSourceOptions(
            { resourceId: props.resourceId, dataSection: 'input' },
            { resourceId: props.resourceId, dataSection: 'output' },
            kind
        );
        return { fields: getOptions('field'), objects: getOptions('object') };
    });

    function hintOf(entry: Entry) {
        return dataSectionInformationService.getEntryHint(props.resourceId, 'output', entry.kind, entry.informationId, entry.entryId);
    }

    function noteOf(entry: Entry): RowNote | undefined {
        const missingFlow = dataSectionInformationService.getMissingFlowNote(props.resourceId, entry);
        if (missingFlow) return missingFlow;
        return outputUsageService.isUnusedEntry(props.resourceId, entry) ? { text: 'Not used by any other resource', tone: 'unused' } : undefined;
    }

    // Forwarding gets a flow inside the resource, from its input to its output
    function forward(kind: InformationKind, option: InformationOption | undefined) {
        if (!option || !resource.value) return;
        const source = { source: { resourceId: resource.value.id, dataSection: 'input' as const, entryId: option.entryId } };
        resourceStore.addInformation(props.resourceId, 'output', kind, kind === 'field'
            ? { informationFieldId: option.id, ...source }
            : { informationObjectId: option.id, ...source });
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Forwarded</div>
        <InformationRows
            :entries="information.arrived"
            :flow-of="dataSectionInformationService.getArrivingFlow"
            :note-of="noteOf"
            :hint-of="hintOf"
            removable
            @remove="entry => resourceStore.removeInformation(resourceId, 'output', entry.entryId)"
        />
        <div class="information-pickers">
            <Select
                v-if="!section?.onlyFields"
                :model-value="undefined"
                :options="forwardable.objects"
                option-label="label"
                option-disabled="disabled"
                placeholder="+ Object"
                filter
                filter-placeholder="Search object"
                empty-message="No objects come into the input"
                size="small"
                class="detail-prime-select"
                @change="event => forward('object', event.value)"
            />
            <Select
                :model-value="undefined"
                :options="forwardable.fields"
                option-label="label"
                option-disabled="disabled"
                placeholder="+ Field"
                filter
                filter-placeholder="Search field"
                empty-message="No fields come into the input"
                size="small"
                class="detail-prime-select"
                @change="event => forward('field', event.value)"
            />
        </div>

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :entries="information.withoutFlow"
            :repairs-of="entry => flowRepairService.getRepairs(resourceId, 'output', entry)"
            @repair="(entry, chosen) => flowRepairService.repair(resourceId, 'output', entry, chosen)"
            :note-of="noteOf"
            :hint-of="hintOf"
            removable
            @remove="entry => resourceStore.removeInformation(resourceId, 'output', entry.entryId)"
        />
        <NewInformationRow
            :fields-only="section?.onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'output', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'output', 'object', informationObject)"
        />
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
