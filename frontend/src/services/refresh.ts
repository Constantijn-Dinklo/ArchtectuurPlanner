import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";

// A change in the backend can change more than what was changed: adding information can make a flow and a
// connection, removing it removes the flows it had, and what external elements receive follows the connections
// and apis to them. Every write reloads these afterwards, here, and never from a watcher.
// The stores take over what came back in place, so only what really changed is drawn again
export async function refreshAfterChange() {
    await Promise.all([
        useResourceStore().fetchResources(),
        useInformationFlowStore().fetchInformationFlows(),
        useConnectionStore().fetchConnections()
    ]);
}

// A removed resource takes its apis with it, and what is inside it (its scripts, endpoints, tables, ...)
export async function refreshAfterDelete() {
    await Promise.all([
        refreshAfterChange(),
        useApiStore().fetchApis()
    ]);
}
