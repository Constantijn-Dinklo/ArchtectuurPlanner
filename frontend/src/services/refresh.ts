import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";

// Called by every write, never from a watcher: a watcher on data that depends on what it fetches keeps fetching
export async function refreshAfterChange() {
    await Promise.all([
        useResourceStore().fetchResources(),
        useInformationFlowStore().fetchInformationFlows(),
        useConnectionStore().fetchConnections()
    ]);
}

export async function refreshWithApis() {
    await Promise.all([
        refreshAfterChange(),
        useApiStore().fetchApis()
    ]);
}

export const refreshAfterDelete = refreshWithApis;
