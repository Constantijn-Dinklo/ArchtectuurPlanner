<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationTransferService } from '../../services/informationTransfer.service';
    import { useDataSectionInformationService, type InformationKind, type RowNote } from '../../services/dataSectionInformation.service';
    import { findDataSection } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import { useFlowRepairService } from '../../services/flowRepair.service';
    import NewInformationRow from './NewInformationRow.vue';

    // What a resource takes in: what it receives from other parts, chosen and removed under Receives from (Reads from
    // for a script), and new information it takes in from people or from outside the landscape
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const informationTransferService = useInformationTransferService();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    // The input of the resource, as its type table describes it: its label, and whether it only holds fields
    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'input') : undefined);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'input'));
    const count = computed(() => {
        const held = resourceStore.getDataSection(props.resourceId, 'input');
        return held.fieldIds.length + held.objectIds.length;
    });

    function flowOf(kind: InformationKind, id: string) {
        return dataSectionInformationService.getArrivingFlow(props.resourceId, 'input', kind, id);
    }

    function noteOf(kind: InformationKind, id: string): RowNote | undefined {
        const missingFlow = dataSectionInformationService.getMissingFlowNote(props.resourceId, 'input', kind, id);
        if (missingFlow) return missingFlow;
        const sourceId = kind === 'field'
            ? informationTransferService.getUnsentInputFieldSource(props.resourceId, id)
            : informationTransferService.getUnsentInputObjectSource(props.resourceId, id);
        if (!sourceId) return undefined;
        return { text: `Sent from ${resourceStore.getResource(sourceId)?.name ?? 'another part'} through an API that does not send it`, tone: 'warning' };
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Received</div>
        <InformationRows
            :field-ids="information.arrived.fieldIds"
            :object-ids="information.arrived.objectIds"
            :flow-of="flowOf"
            :note-of="noteOf"
            empty="Nothing comes in from other parts yet"
        />

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :field-ids="information.withoutFlow.fieldIds"
            :object-ids="information.withoutFlow.objectIds"
            :repairs-of="(kind, id) => flowRepairService.getRepairs(resourceId, 'input', kind, id)"
            @repair="(kind, id, chosen) => flowRepairService.repair(resourceId, 'input', kind, id, chosen)"
            :note-of="noteOf"
            removable
            @remove="(kind, id) => resourceStore.removeInformation(resourceId, 'input', kind, id)"
        />
        <NewInformationRow
            :fields-only="section?.onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'input', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'input', 'object', informationObject)"
        />
    </section>
</template>
