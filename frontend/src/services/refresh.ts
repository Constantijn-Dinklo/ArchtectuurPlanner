import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";

// A change in the backend can change more than what was changed: adding information can make a flow and a
// connection, removing it removes the flows it had, and what external elements receive follows the flows to them.
// Every write reloads these afterwards, here, and never from a watcher.
// The stores take over what came back in place, so only what really changed is drawn again
export async function refreshAfterChange() {
    await Promise.all([
        useResourceStore().fetchResources(),
        useInformationFlowStore().fetchInformationFlows(),
        useConnectionStore().fetchConnections()
    ]);
}

// A change that also changes apis: a removed resource takes its apis with it (and what is inside it: its scripts,
// endpoints, tables, ...), and "comes from" through an api adds what is copied to the api (connections are reloaded by refreshAfterChange)
export async function refreshWithApis() {
    await Promise.all([
        refreshAfterChange(),
        useApiStore().fetchApis()
    ]);
}

export const refreshAfterDelete = refreshWithApis;
