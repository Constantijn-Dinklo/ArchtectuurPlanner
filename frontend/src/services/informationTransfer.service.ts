import type { InformationFlow } from "../stores/information/informationFlow.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useCarriedInformationService } from "./carriedInformation.service";
import { useFlowItemsService } from "./flowItems.service";

export function useInformationTransferService() {
    const { carries } = useCarriedInformationService();
    const { getFlowPath } = useFlowItemsService();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();

    function isSentByApi(flow: InformationFlow) {
        const connection = connectionStore.getConnection(flow.connectionId);
        if (connection?.kind !== 'api') return true;
        return carries(apiStore.getApi(connection.apiId), getFlowPath(flow));
    }

    return { isSentByApi };
}
