import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import type { Entry } from "../types/resource.type";

export function useOutputUsageService() {
    const informationFlowStore = useInformationFlowStore();
    const resourceStore = useResourceStore();

    function isUnusedEntry(resourceId: string, entry: Entry) {
        return ![entry, ...resourceStore.getEntriesWithin(entry.entryId)].some(({ entryId }) =>
            informationFlowStore.getFlowsOutOfEntry(entryId).some(flow => flow.targetInformationSection.resourceId !== resourceId)
        );
    }

    return { isUnusedEntry };
}
