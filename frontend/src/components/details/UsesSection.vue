<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { findDataSection, getParentDataSections } from '../../types/resource.type';
    import type { Picked } from '../../types/informationTree.types';
    import InformationRows from './InformationRows.vue';
    import InformationTreePicker from './InformationTreePicker.vue';

    // What an endpoint uses: information of its parent (what an application outputs), each with a flow from there.
    // The endpoint is part of its parent, so that flow needs no connection. What no flow brings anymore stays, with
    // a problem
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));
    const parent = computed(() => resourceStore.getParent(props.resourceId));

    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'uses') : undefined);
    const count = computed(() => resourceStore.getLooseEntries(props.resourceId, 'uses').length);
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'uses'));

    // The data section of the parent it uses from, from the type table: the output of an application
    const parentDataSection = computed(() =>
        resource.value && parent.value ? getParentDataSections(parent.value.type, resource.value.type, 'uses')[0] : undefined
    );

    // What can be used: what the parent holds there, also a part of an object on its own. Using it gets a flow from there
    const from = computed(() => parent.value && parentDataSection.value ? { resourceId: parent.value.id, dataSection: parentDataSection.value } : undefined);
    const to = computed(() => ({ resourceId: props.resourceId, dataSection: 'uses' as const }));
    const usable = computed(() => from.value ? dataSectionInformationService.getPickNodes(from.value, to.value, section.value?.onlyFields) : []);

    async function addPicked(picked: Picked[]) {
        return !!from.value && dataSectionInformationService.addPicked(from.value, to.value, picked);
    }

    const emptyText = computed(() => `${parent.value?.name ?? 'Its application'} has no ${parentDataSection.value ?? 'information'} to use yet`);
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">From {{ parent?.name ?? 'its application' }}</div>
        <InformationRows
            :resource-id="resourceId"
            data-section="uses"
            :entries="information.arrived"
            empty="Nothing used yet"
            removable
        />
        <InformationTreePicker
            :nodes="usable"
            :placeholder="`+ Use from ${parent?.name ?? 'its application'}…`"
            :empty-message="emptyText"
            :send="addPicked"
        />

        <template v-if="information.withoutFlow.length">
            <div class="detail-subtitle">Without a flow</div>
            <InformationRows
                :resource-id="resourceId"
                data-section="uses"
                :entries="information.withoutFlow"
                removable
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
