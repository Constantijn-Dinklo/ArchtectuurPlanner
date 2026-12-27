import type { InformationFlow } from "../stores/information/informationFlow.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useCarriedInformationService } from "./carriedInformation.service";
import { useFlowItemsService } from "./flowItems.service";

// How a flow gets to the other end: through its connection. Whether that is a problem is up to the information problems service
export function useInformationTransferService() {
    const { carries } = useCarriedInformationService();
    const { getFlowPath } = useFlowItemsService();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();

    // Whether the api of the flow's connection sends the information (in an object: whether the api carries that part of
    // it); true when it does not go through an api
    function isSentByApi(flow: InformationFlow) {
        const connection = connectionStore.getConnection(flow.connectionId);
        if (connection?.kind !== 'api') return true;
        return carries(apiStore.getApi(connection.apiId), getFlowPath(flow));
    }

    return { isSentByApi };
}
