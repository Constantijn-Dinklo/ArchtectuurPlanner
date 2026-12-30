<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { findDataSection } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import NewInformationRow from './NewInformationRow.vue';

    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));

    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'contains') : undefined);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'contains'));
    const count = computed(() => resourceStore.getLooseEntries(props.resourceId, 'contains').length);
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Written to it</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="contains"
            :entries="information.arrived"
            empty="Nothing is written to it yet"
            removable
            editable
        />

        <div class="detail-subtitle">Without a flow</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="contains"
            :entries="information.withoutFlow"
            removable
            editable
        />
        <NewInformationRow
            :fields-only="section?.onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'contains', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'contains', 'object', informationObject)"
        />
    </section>
</template>
