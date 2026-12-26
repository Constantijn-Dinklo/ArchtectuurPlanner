<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { findDataSection } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import NewInformationRow from './NewInformationRow.vue';

    // What a resource takes in: what it receives from other parts, chosen under Receives from (Reads from for a
    // script), and new information it takes in from people or from outside the landscape. Everything can be removed here,
    // also what a flow still brings: its flows go with it
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    // The input of the resource, as its type table describes it: its label, and whether it only holds fields
    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'input') : undefined);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'input'));
    const count = computed(() => resourceStore.getLooseEntries(props.resourceId, 'input').length);

</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Received</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="input"
            :entries="information.arrived"
            empty="Nothing comes in from other parts yet"
            removable
            editable
        />

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="input"
            :entries="information.withoutFlow"
            removable
            editable
        />
        <NewInformationRow
            :fields-only="section?.onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'input', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'input', 'object', informationObject)"
        />
    </section>
</template>
