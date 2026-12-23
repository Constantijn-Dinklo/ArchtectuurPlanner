<script setup lang="ts">
    import { computed } from 'vue';
    import { useInformationFlowStore, type InformationFlow } from '../../stores/information/informationFlow.store';
    import { useConnectionStore } from '../../stores/connection.store';
    import { useInformationSourceService } from '../../services/informationSource.service';
    import { useResourceStore } from '../../stores/resources/resource.store';

    // Shows through which connection the information of a flow comes into the target, with a choice when there
    // are several connections between the two. A connection of which nobody knows how it works yet gets a warning.
    // showSender: name where it comes from as well, for information that arrives from more than one place
    const props = defineProps<{
        flow: InformationFlow;
        showSender?: boolean;
    }>();

    const informationFlowStore = useInformationFlowStore();
    const connectionStore = useConnectionStore();
    const informationSourceService = useInformationSourceService();
    const resourceStore = useResourceStore();

    const connection = computed(() => connectionStore.getConnection(props.flow.connectionId));
    const isUnknown = computed(() => connection.value?.kind === 'unknown');
    const label = computed(() => informationSourceService.describeFlowRoute(props.flow));
    const prefix = computed(() => props.showSender ? `${resourceStore.getResource(props.flow.source.resourceId)?.name ?? 'Unknown'} ` : '');

    // A script decides itself what it carries, so its flows cannot move
    const candidates = computed(() =>
        informationSourceService.getCarryingConnections(props.flow.source.resourceId, props.flow.target.resourceId)
    );

    function choose(connectionId: string) {
        informationFlowStore.setFlowConnection(props.flow.id, connectionId);
    }
</script>

<template>
    <select
        v-if="candidates.length > 1"
        class="via-select"
        :class="{ unknown: isUnknown }"
        :value="flow.connectionId ?? ''"
        title="The connection this information comes through"
        @click.stop
        @change="choose(($event.target as HTMLSelectElement).value)"
    >
        <option
            v-for="candidate in candidates"
            :key="candidate.id"
            :value="candidate.id"
        >
            {{ prefix }}via {{ informationSourceService.describeConnection(candidate) }}
        </option>
    </select>

    <span
        v-else-if="label"
        class="via"
        :class="{ unknown: isUnknown }"
        :title="isUnknown ? 'It is not known yet how this information gets here' : `Comes through ${label}`"
    >
        <i v-if="isUnknown" class="pi pi-exclamation-triangle" />
        {{ prefix }}via {{ label }}
    </span>
</template>

<style scoped>
.via {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 55%;
    overflow: hidden;

    color: #94a3b8;
    font-size: 10px;
    white-space: nowrap;
    text-overflow: ellipsis;
}

/* A warning: the information gets here, but nobody knows how yet */
.via.unknown {
    color: #d97706;
}

.via.unknown .pi {
    font-size: 9px;
}

.via-select {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 55%;
    height: 20px;
    padding: 0 4px;

    border: 1px solid #e2e8f0;
    border-radius: 5px;
    outline: none;
    background: #ffffff;

    color: #64748b;
    font: inherit;
    font-size: 10px;
    cursor: pointer;
}

.via-select:focus {
    border-color: #a5b4fc;
}

.via-select.unknown {
    border-color: #fcd34d;
    background: #fffbeb;
    color: #b45309;
}
</style>
