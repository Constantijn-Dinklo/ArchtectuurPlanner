<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService, type InformationKind, type RowNote } from '../../services/dataSectionInformation.service';
    import { findDataSection } from '../../types/resource.type';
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
    const count = computed(() => {
        const held = resourceStore.getDataSection(props.resourceId, 'contains');
        return held.fieldIds.length + held.objectIds.length;
    });

    function flowOf(kind: InformationKind, id: string) {
        return dataSectionInformationService.getArrivingFlow(props.resourceId, 'contains', kind, id);
    }

    function noteOf(kind: InformationKind, id: string): RowNote | undefined {
        return dataSectionInformationService.getMissingFlowNote(props.resourceId, 'contains', kind, id);
    }

    function remove(kind: InformationKind, id: string) {
        resourceStore.removeInformation(props.resourceId, 'contains', kind, id);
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
            :field-ids="information.arrived.fieldIds"
            :object-ids="information.arrived.objectIds"
            :flow-of="flowOf"
            empty="Nothing is written to it yet"
            removable
            @remove="remove"
        />

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :field-ids="information.withoutFlow.fieldIds"
            :object-ids="information.withoutFlow.objectIds"
            :repairs-of="(kind, id) => flowRepairService.getRepairs(resourceId, 'contains', kind, id)"
            @repair="(kind, id, chosen) => flowRepairService.repair(resourceId, 'contains', kind, id, chosen)"
            :note-of="noteOf"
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
