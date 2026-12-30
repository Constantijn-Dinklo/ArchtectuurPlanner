<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { findDataSection } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import NewInformationRow from './NewInformationRow.vue';
    import InformationTreePicker from './InformationTreePicker.vue';

    // What a resource puts out: what it forwards from its input (a flow inside the resource), and new information
    // it makes itself. Where it goes is chosen under Sends to (Writes to for a script)
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    // The output of the resource, as its type table describes it: its label, and whether it only holds fields
    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'output') : undefined);
    const count = computed(() => resourceStore.getLooseEntries(props.resourceId, 'output').length);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'output'));

    // What can be forwarded: what comes into the input, also a part of an object on its own
    const input = computed(() => ({ resourceId: props.resourceId, dataSection: 'input' as const }));
    const output = computed(() => ({ resourceId: props.resourceId, dataSection: 'output' as const }));
    const forwardable = computed(() => dataSectionInformationService.getPickNodes(input.value, output.value, section.value?.onlyFields));

</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Forwarded</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="output"
            :entries="information.arrived"
            removable
            editable
        />
        <!-- Forwarding gets a flow inside the resource, from its input to its output -->
        <InformationTreePicker
            :nodes="forwardable"
            placeholder="+ Forward from the input…"
            empty-message="Nothing comes into the input"
            :send="picked => dataSectionInformationService.addPicked(input, output, picked)"
        />

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="output"
            :entries="information.withoutFlow"
            removable
            editable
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
