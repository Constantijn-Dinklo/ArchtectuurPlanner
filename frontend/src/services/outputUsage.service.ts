import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import type { Entry } from "../types/resource.type";

// An output of a resource, or what an external element provides, is a dead end when no flow carries it from that
// resource to another resource: another application, a table, or one of its own endpoints (dashboard, map, download, ...).
// The flow application (input) -> application (output) does not count, since its target is the resource itself.
// A script that reads it from the resource has a flow for it like any other part.
// An object counts as used as well when something in it goes somewhere on its own
export function useOutputUsageService() {
    const informationFlowStore = useInformationFlowStore();
    const resourceStore = useResourceStore();

    function isUnusedEntry(resourceId: string, entry: Entry) {
        return ![entry, ...resourceStore.getEntriesWithin(entry.entryId)].some(({ entryId }) =>
            informationFlowStore.getFlowsOutOfEntry(entryId).some(flow => flow.target.resourceId !== resourceId)
        );
    }

    return { isUnusedEntry };
}
