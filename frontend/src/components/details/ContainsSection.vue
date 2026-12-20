<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { findDataSection, type Entry } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import { useFlowRepairService } from '../../services/flowRepair.service';
    import NewInformationRow from './NewInformationRow.vue';

    // What a file or table holds: what is written to it from other parts (chosen under their Sends to or Writes to),
    // and new information stored in it. What was written stays when the write goes, so everything can be removed here
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    // The contains of the resource, as its type table describes it: its label, and whether it only holds fields
    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'contains') : undefined);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'contains'));
    const count = computed(() => resourceStore.getEntries(props.resourceId, 'contains').length);

    function remove(entry: Entry) {
        resourceStore.removeInformation(props.resourceId, 'contains', entry.entryId);
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Written to it</div>
        <InformationRows
            :entries="information.arrived"
            :flow-of="dataSectionInformationService.getArrivingFlow"
            empty="Nothing is written to it yet"
            removable
            @remove="remove"
        />

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :entries="information.withoutFlow"
            :repairs-of="entry => flowRepairService.getRepairs(resourceId, 'contains', entry)"
            @repair="(entry, chosen) => flowRepairService.repair(resourceId, 'contains', entry, chosen)"
            :note-of="entry => dataSectionInformationService.getMissingFlowNote(resourceId, entry)"
            removable
            @remove="remove"
        />
        <NewInformationRow
            :fields-only="section?.onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'contains', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'contains', 'object', informationObject)"
        />
    </section>
</template>
