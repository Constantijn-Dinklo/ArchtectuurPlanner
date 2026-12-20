<script setup lang="ts">
    import { computed } from 'vue';
    import { Select } from 'primevue';
    import { useApiStore, type Api } from '../../stores/api.store';
    import { useCarriedInformationService } from '../../services/carriedInformation.service';
    import { useSendableInformationService, type SendableInformation } from '../../services/sendableInformation.service';
    import CarriedInformationRows from './CarriedInformationRows.vue';

    // Edits what an api carries: rows for what it carries, pickers for what its owner can pass on
    const props = defineProps<{
        api: Api;
    }>();

    const apiStore = useApiStore();
    const { getEntriesIn, getFlowsThrough, getUsedEntryIds } = useCarriedInformationService();
    const sendableInformationService = useSendableInformationService();

    const sendableFields = computed(() => sendableInformationService.getSendableFields(props.api.applicationId));
    const sendableObjects = computed(() => sendableInformationService.getSendableObjects(props.api.applicationId));

    const usedEntryIds = computed(() => getUsedEntryIds(props.api, getFlowsThrough(props.api.id)));

    // What the api already carries on its own cannot be picked again; what it only carries in an object can
    const carriedIds = computed(() => new Set(getEntriesIn(props.api, null).map(entry => entry.informationId)));

    function isCarried(option: SendableInformation) {
        return carriedIds.value.has(option.id);
    }
</script>

<template>
    <div class="carried-information">
        <CarriedInformationRows :api="api" :used-entry-ids="usedEntryIds" />

        <div class="carried-pickers">
            <Select
                v-if="sendableObjects.length"
                :model-value="undefined"
                :options="sendableObjects"
                option-label="label"
                :option-disabled="isCarried"
                placeholder="+ Object"
                filter
                filter-placeholder="Search object"
                size="small"
                class="detail-prime-select carried-select"
                @change="event => event.value && apiStore.addInformation(api.id, 'object', event.value.id)"
            />
            <Select
                :model-value="undefined"
                :options="sendableFields"
                option-label="label"
                :option-disabled="isCarried"
                placeholder="+ Field"
                filter
                filter-placeholder="Search field"
                empty-message="The source has no information to send"
                size="small"
                class="detail-prime-select carried-select"
                @change="event => event.value && apiStore.addInformation(api.id, 'field', event.value.id)"
            />
        </div>
    </div>
</template>

<style scoped>
.carried-pickers {
    display: flex;
    gap: 4px;
    margin-top: 4px;
}

.carried-pickers :deep(.carried-select.p-select) {
    flex: 1;
    min-width: 0;
}
</style>
