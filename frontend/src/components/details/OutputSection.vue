<script setup lang="ts">
    import { computed } from 'vue';
    import { Select } from 'primevue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import { useOutputUsageService } from '../../services/outputUsage.service';
    import { useDataSectionInformationService, type InformationKind, type RowNote } from '../../services/dataSectionInformation.service';
    import { findDataSection } from '../../types/resource.type';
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
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const outputUsageService = useOutputUsageService();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    // The output of the resource, as its type table describes it: its label, and whether it only holds fields
    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'output') : undefined);
    const output = computed(() => resourceStore.getDataSection(props.resourceId, 'output'));
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'output'));

    // What can be forwarded: what comes into the input, also a single field out of an object
    const forwardable = computed(() => {
        const flowingIn = dataSectionInformationService.getFlowingIn(props.resourceId, 'output');
        const byLabel = (options: InformationOption[]) => options.sort((a, b) => a.label.localeCompare(b.label));
        return {
            fields: byLabel(flowingIn.fieldIds.map(id => ({ id, label: informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field' }))),
            objects: byLabel(flowingIn.objectIds.map(id => ({ id, label: informationObjectStore.getInformationObject(id)?.objectName ?? 'Unknown object' })))
        };
    });

    function flowOf(kind: InformationKind, id: string) {
        return dataSectionInformationService.getArrivingFlow(props.resourceId, 'output', kind, id);
    }

    function isUnused(kind: InformationKind, id: string) {
        return kind === 'field'
            ? outputUsageService.isUnusedOutputField(props.resourceId, id)
            : outputUsageService.isUnusedOutputObject(props.resourceId, id);
    }

    function noteOf(kind: InformationKind, id: string): RowNote | undefined {
        const missingFlow = dataSectionInformationService.getMissingFlowNote(props.resourceId, 'output', kind, id);
        if (missingFlow) return missingFlow;
        return isUnused(kind, id) ? { text: 'Not used by any other resource', tone: 'unused' } : undefined;
    }

    // Forwarding gets a flow inside the resource, from its input to its output
    function forward(kind: InformationKind, option: InformationOption | undefined) {
        if (!option || !resource.value) return;
        const source = { source: { resourceId: resource.value.id, dataSection: 'input' as const } };
        resourceStore.addInformation(props.resourceId, 'output', kind, kind === 'field'
            ? { informationFieldId: option.id, ...source }
            : { informationObjectId: option.id, ...source });
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ output.fieldIds.length + output.objectIds.length }}</span>
        </div>

        <div class="detail-subtitle">Forwarded</div>
        <InformationRows
            :field-ids="information.arrived.fieldIds"
            :object-ids="information.arrived.objectIds"
            :flow-of="flowOf"
            :note-of="noteOf"
            removable
            @remove="(kind, id) => resourceStore.removeInformation(resourceId, 'output', kind, id)"
        />
        <div class="information-pickers">
            <Select
                v-if="!section?.onlyFields"
                :model-value="undefined"
                :options="forwardable.objects"
                option-label="label"
                :option-disabled="(option: InformationOption) => output.objectIds.includes(option.id)"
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
                :option-disabled="(option: InformationOption) => output.fieldIds.includes(option.id)"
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
            :field-ids="information.withoutFlow.fieldIds"
            :object-ids="information.withoutFlow.objectIds"
            :repairs-of="(kind, id) => flowRepairService.getRepairs(resourceId, 'output', kind, id)"
            @repair="(kind, id, chosen) => flowRepairService.repair(resourceId, 'output', kind, id, chosen)"
            :note-of="noteOf"
            removable
            @remove="(kind, id) => resourceStore.removeInformation(resourceId, 'output', kind, id)"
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
