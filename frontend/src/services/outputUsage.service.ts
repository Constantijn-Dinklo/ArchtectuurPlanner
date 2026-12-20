import { computed } from "vue";
import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import type { Entry } from "../types/resource.type";

// An output of a resource is a dead end when no flow carries it from that resource to another resource: another
// application, a table, or one of its own endpoints (dashboard, map, download, ...).
// The flow application (input) -> application (output) does not count, since its target is the resource itself.
// A script that reads it from the resource has a flow for it like any other part.
// What an api carries is unused when no flow goes through any of its connections for it. An object counts as used as
// well when something in it goes somewhere on its own
export function useOutputUsageService() {
    const informationFlowStore = useInformationFlowStore();
    const connectionStore = useConnectionStore();
    const informationObjectStore = useInformationObjectStore();

    const resourceStore = useResourceStore();

    function isUnusedEntry(resourceId: string, entry: Entry) {
        return ![entry, ...resourceStore.getEntriesWithin(entry.entryId)].some(({ entryId }) =>
            informationFlowStore.getFlowsOutOfEntry(entryId).some(flow => flow.target.resourceId !== resourceId)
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
        const contents = informationObjectStore.getContents([informationId]);
        return ![...contents.fieldIds, ...contents.objectIds].some(id => used.has(id));
    }

    return { isUnusedEntry, isUnusedInApi };
}
