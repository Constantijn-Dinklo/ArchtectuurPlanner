<script setup lang="ts">
    import { computed, nextTick } from 'vue';
    import { useInformationFlowStore, type InformationFlow } from '../../stores/information/informationFlow.store';
    import { useConnectionStore } from '../../stores/connection.store';
    import { getSeverity } from '../../services/informationProblems.service';
    import { useInformationSourceService } from '../../services/informationSource.service';
    import { useResourceStore } from '../../stores/resources/resource.store';

    // Shows through which connection the information of a flow comes into the target, with a choice when there
    // are several connections between the two. A connection of which nobody knows how it works yet is coloured
    // as on the arrow.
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
    const severity = computed(() => isUnknown.value ? getSeverity('unknownWay') : undefined);
    const label = computed(() => informationSourceService.describeFlowRoute(props.flow));
    const prefix = computed(() => props.showSender ? `${resourceStore.getResource(props.flow.source.resourceId)?.name ?? 'Unknown'} ` : '');

    // A script decides itself what it carries, so its flows cannot move
    const candidates = computed(() =>
        informationSourceService.getCarryingConnections(props.flow.source.resourceId, props.flow.target.resourceId)
    );

    // The browser shows the choice right away. When it is refused the flow does not change, so nothing is drawn again:
    // the dropdown is put back to the connection the flow goes through
    async function choose(select: HTMLSelectElement) {
        await informationFlowStore.moveFlowToConnection(props.flow.id, select.value);
        await nextTick();
        select.value = props.flow.connectionId ?? '';
    }
</script>

<template>
    <select
        v-if="candidates.length > 1"
        class="via-select"
        :class="severity"
        :value="flow.connectionId ?? ''"
        title="The connection this information comes through"
        @click.stop
        @change="choose($event.target as HTMLSelectElement)"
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
        :class="severity"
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

/* The information gets here, but nobody knows how yet */
.via.error {
    color: #dc2626;
}

.via.warning {
    color: #d97706;
}

.via .pi {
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

.via-select.error {
    border-color: #fca5a5;
    background: #fef2f2;
    color: #b91c1c;
}

.via-select.warning {
    border-color: #fcd34d;
    background: #fffbeb;
    color: #b45309;
}
</style>
