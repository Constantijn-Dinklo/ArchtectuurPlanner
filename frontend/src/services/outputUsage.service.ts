import { computed } from "vue";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import type { Entry } from "../types/resource.type";

// An output of a resource is a dead end when no flow carries it from that resource to another resource: another
// application, a table, or one of its own endpoints (dashboard, map, download, ...).
// The flow application (input) -> application (output) does not count, since its target is the resource itself.
// A script that reads it from the resource has a flow for it like any other part.
// What an api carries is unused when no flow goes through any of its connections for it. An object counts as used as
// well when one of its fields goes through on its own
export function useOutputUsageService() {
    const informationFlowStore = useInformationFlowStore();
    const connectionStore = useConnectionStore();
    const informationObjectStore = useInformationObjectStore();

    const usedOutputs = computed(() => new Set(
        informationFlowStore.flows
            .filter(flow => flow.source.resourceId !== flow.target.resourceId)
            .map(flow => `${flow.source.resourceId}:${flow.informationId}`)
    ));

    function isUnusedOutput(resourceId: string, informationId: string) {
        return !usedOutputs.value.has(`${resourceId}:${informationId}`);
    }

    // The same for one entry of an output, when the information is there more than once
    function isUnusedEntry(resourceId: string, entry: Entry) {
        return !informationFlowStore.getFlowsOutOfEntry(entry.entryId).some(flow =>
            flow.informationId === entry.informationId && flow.target.resourceId !== resourceId
        );
    }

    // Per api: the ids of the fields and objects that go through one of its connections
    const usedThroughApis = computed(() => {
        const used = new Map<string, Set<string>>();
        for (const flow of informationFlowStore.flows) {
            const connection = connectionStore.getConnection(flow.connectionId);
            if (connection?.kind !== 'api') continue;
            const apiUsed = used.get(connection.apiId) ?? new Set<string>();
            apiUsed.add(flow.informationId);
            used.set(connection.apiId, apiUsed);
        }
        return used;
    });

    function isUnusedInApi(apiId: string, kind: 'field' | 'object', informationId: string) {
        const used = usedThroughApis.value.get(apiId);
        if (!used) return true;
        if (used.has(informationId)) return false;
        if (kind === 'field') return true;
        const fieldIds = informationObjectStore.getInformationObject(informationId)?.informationFieldIds ?? [];
        return !fieldIds.some(fieldId => used.has(fieldId));
    }

    return { isUnusedOutput, isUnusedEntry, isUnusedInApi };
}
