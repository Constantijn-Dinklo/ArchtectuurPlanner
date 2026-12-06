<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useSlotInformationService, type InformationKind } from '../../services/slotInformation.service';
    import { RESOURCE_TYPES, SLOTS } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import NewInformationRow from './NewInformationRow.vue';

    // What a file or table holds: what is written to it from other parts (chosen under their Sends to or Writes to),
    // and new information stored in it. What was written stays when the write goes, so everything can be removed here
    const props = withDefaults(defineProps<{
        resourceId: string;
        // E.g. "Columns" for a table
        title?: string;
    }>(), {
        title: SLOTS.contains.label
    });

    const resourceStore = useResourceStore();
    const slotInformationService = useSlotInformationService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));
    const information = computed(() => slotInformationService.getSplit(props.resourceId, 'contains'));
    const count = computed(() => {
        const slot = resourceStore.getSlot(props.resourceId, 'contains');
        return slot.fieldIds.length + slot.objectIds.length;
    });

    function relationOf(kind: InformationKind, id: string) {
        return slotInformationService.getArrivingRelation(props.resourceId, 'contains', kind, id);
    }

    function remove(kind: InformationKind, id: string) {
        resourceStore.removeInformation(props.resourceId, 'contains', kind, id);
    }
</script>

<template>
    <section v-if="resource" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ title }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Written to it</div>
        <InformationRows
            :field-ids="information.arrived.fieldIds"
            :object-ids="information.arrived.objectIds"
            :relation-of="relationOf"
            empty="Nothing is written to it yet"
            removable
            @remove="remove"
        />

        <div class="detail-subtitle">Made here</div>
        <InformationRows
            :field-ids="information.made.fieldIds"
            :object-ids="information.made.objectIds"
            removable
            @remove="remove"
        />
        <NewInformationRow
            :fields-only="RESOURCE_TYPES[resource.type].onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'contains', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'contains', 'object', informationObject)"
        />
    </section>
</template>
