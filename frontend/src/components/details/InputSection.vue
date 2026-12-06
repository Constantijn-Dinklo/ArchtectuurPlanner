<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationTransferService } from '../../services/informationTransfer.service';
    import { useSlotInformationService, type InformationKind, type RowNote } from '../../services/slotInformation.service';
    import { RESOURCE_TYPES, SLOTS } from '../../types/resource.type';
    import InformationRows from './InformationRows.vue';
    import NewInformationRow from './NewInformationRow.vue';

    // What a resource takes in: what it receives from other parts, chosen and removed under Receives from (Reads from
    // for a script), and new information it takes in from people or from outside the landscape
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const informationTransferService = useInformationTransferService();
    const slotInformationService = useSlotInformationService();

    const resource = computed(() => resourceStore.getResource(props.resourceId));
    const information = computed(() => slotInformationService.getSplit(props.resourceId, 'input'));
    const count = computed(() => {
        const slot = resourceStore.getSlot(props.resourceId, 'input');
        return slot.fieldIds.length + slot.objectIds.length;
    });

    function relationOf(kind: InformationKind, id: string) {
        return slotInformationService.getArrivingRelation(props.resourceId, 'input', kind, id);
    }

    function noteOf(kind: InformationKind, id: string): RowNote | undefined {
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
            <span>{{ SLOTS.input.label }}</span>
            <span class="detail-count">{{ count }}</span>
        </div>

        <div class="detail-subtitle">Received</div>
        <InformationRows
            :field-ids="information.arrived.fieldIds"
            :object-ids="information.arrived.objectIds"
            :relation-of="relationOf"
            :note-of="noteOf"
            empty="Nothing comes in from other parts yet"
        />

        <div class="detail-subtitle">Made here</div>
        <InformationRows
            :field-ids="information.made.fieldIds"
            :object-ids="information.made.objectIds"
            removable
            @remove="(kind, id) => resourceStore.removeInformation(resourceId, 'input', kind, id)"
        />
        <NewInformationRow
            :fields-only="RESOURCE_TYPES[resource.type].onlyFields"
            @add-field="field => resourceStore.addInformation(resourceId, 'input', 'field', field)"
            @add-object="informationObject => resourceStore.addInformation(resourceId, 'input', 'object', informationObject)"
        />
    </section>
</template>
