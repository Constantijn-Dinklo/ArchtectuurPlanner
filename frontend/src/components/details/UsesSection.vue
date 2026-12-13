<script setup lang="ts">
    import { computed } from 'vue';
    import { Select } from 'primevue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import { useDataSectionInformationService, type InformationKind, type RowNote } from '../../services/dataSectionInformation.service';
    import { findDataSection, getParentDataSections } from '../../types/resource.type';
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
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));
    const parent = computed(() => resourceStore.getParent(props.resourceId));

    const section = computed(() => resource.value ? findDataSection(resource.value.type, 'uses') : undefined);
    const uses = computed(() => resourceStore.getDataSection(props.resourceId, 'uses'));
    const information = computed(() => dataSectionInformationService.getSplit(props.resourceId, 'uses'));

    // The data section of the parent it uses from, from the type table: the output of an application
    const parentDataSection = computed(() =>
        resource.value && parent.value ? getParentDataSections(parent.value.type, resource.value.type, 'uses')[0] : undefined
    );

    // What can be used: what the parent holds there, also a single field out of an object
    const usable = computed(() => {
        const fieldIds = new Set<string>();
        const objectIds = new Set<string>();
        if (parent.value && parentDataSection.value) {
            const held = resourceStore.getDataSection(parent.value.id, parentDataSection.value);
            held.fieldIds.forEach(id => fieldIds.add(id));
            for (const objectId of held.objectIds) {
                objectIds.add(objectId);
                informationObjectStore.getInformationObject(objectId)?.informationFieldIds.forEach(id => fieldIds.add(id));
            }
        }
        const byLabel = (options: InformationOption[]) => options.sort((a, b) => a.label.localeCompare(b.label));
        return {
            fields: byLabel([...fieldIds].map(id => ({ id, label: informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field' }))),
            objects: byLabel([...objectIds].map(id => ({ id, label: informationObjectStore.getInformationObject(id)?.objectName ?? 'Unknown object' })))
        };
    });

    const emptyText = computed(() => `${parent.value?.name ?? 'Its application'} has no ${parentDataSection.value ?? 'information'} to use yet`);

    function flowOf(kind: InformationKind, id: string) {
        return dataSectionInformationService.getArrivingFlow(props.resourceId, 'uses', kind, id);
    }

    function noteOf(kind: InformationKind, id: string): RowNote | undefined {
        return dataSectionInformationService.getMissingFlowNote(props.resourceId, 'uses', kind, id);
    }

    // Using it gets a flow from the data section of the parent
    function use(kind: InformationKind, option: InformationOption | undefined) {
        if (!option || !parent.value || !parentDataSection.value) return;
        const source = { source: { resourceId: parent.value.id, dataSection: parentDataSection.value } };
        resourceStore.addInformation(props.resourceId, 'uses', kind, kind === 'field'
            ? { informationFieldId: option.id, ...source }
            : { informationObjectId: option.id, ...source });
    }

    function remove(kind: InformationKind, id: string) {
        resourceStore.removeInformation(props.resourceId, 'uses', kind, id);
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ section?.label }}</span>
            <span class="detail-count">{{ uses.fieldIds.length + uses.objectIds.length }}</span>
        </div>

        <div class="detail-subtitle">From {{ parent?.name ?? 'its application' }}</div>
        <InformationRows
            :field-ids="information.arrived.fieldIds"
            :object-ids="information.arrived.objectIds"
            :flow-of="flowOf"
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
                :option-disabled="(option: InformationOption) => uses.objectIds.includes(option.id)"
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
                :option-disabled="(option: InformationOption) => uses.fieldIds.includes(option.id)"
                placeholder="+ Field"
                filter
                filter-placeholder="Search field"
                :empty-message="emptyText"
                size="small"
                class="detail-prime-select"
                @change="event => use('field', event.value)"
            />
        </div>

        <template v-if="information.withoutFlow.fieldIds.length || information.withoutFlow.objectIds.length">
            <div class="detail-subtitle">Without a flow</div>
            <InformationRows
                :field-ids="information.withoutFlow.fieldIds"
                :object-ids="information.withoutFlow.objectIds"
                :repairs-of="(kind, id) => flowRepairService.getRepairs(resourceId, 'uses', kind, id)"
                @repair="(kind, id, chosen) => flowRepairService.repair(resourceId, 'uses', kind, id, chosen)"
                :note-of="noteOf"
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
