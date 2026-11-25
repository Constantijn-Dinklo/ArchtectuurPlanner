import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useEndpointStore } from "../stores/endpoint.store";
import { useInformationRelationStore } from "../stores/information/informationRelation.store";
import { useResourceStore } from "../stores/resources/resource.store";

// A change in the backend can change more than what was changed: adding information can make a relation and a
// connection, removing it removes the relations it had, and what external elements receive follows the connections
// and apis to them. Every write reloads these afterwards, here, and never from a watcher.
// The stores take over what came back in place, so only what really changed is drawn again
export async function refreshAfterChange() {
    await Promise.all([
        useResourceStore().fetchResources(),
        useInformationRelationStore().fetchInformationRelations(),
        useConnectionStore().fetchConnections()
    ]);
}

// A removed resource takes its endpoints and apis with it, and what is inside it
export async function refreshAfterDelete() {
    await Promise.all([
        refreshAfterChange(),
        useEndpointStore().fetchEndpoints(),
        useApiStore().fetchApis()
    ]);
}
