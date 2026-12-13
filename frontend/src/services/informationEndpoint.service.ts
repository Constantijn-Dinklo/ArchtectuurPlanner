import { computed } from "vue";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useEndpointInformationService } from "./endpointInformation.service";

// An output of a resource is a dead end when no flow carries it from that resource to another resource,
// and it is not used in one of the endpoints (dashboard, map, download, ...) of the resource.
// The flow application (input) -> application (output) does not count, since its target is the resource itself.
// A script that reads it from the resource has a flow for it like any other part
export function useInformationEndpointService() {
    const informationFlowStore = useInformationFlowStore();
    const endpointInformationService = useEndpointInformationService();

    const usedOutputFields = computed(() => new Set([
        ...informationFlowStore.fieldFlows
            .filter(flow => flow.source.resourceId !== flow.target.resourceId)
            .map(flow => `${flow.source.resourceId}:${flow.informationFieldId}`)
    ]));

    const usedOutputObjects = computed(() => new Set([
        ...informationFlowStore.objectFlows
            .filter(flow => flow.source.resourceId !== flow.target.resourceId)
            .map(flow => `${flow.source.resourceId}:${flow.informationObjectId}`)
    ]));

    function isUnusedOutputField(resourceId: string, informationFieldId: string) {
        return !usedOutputFields.value.has(`${resourceId}:${informationFieldId}`)
            && !endpointInformationService.isFieldInEndpoint(resourceId, informationFieldId);
    }

    function isUnusedOutputObject(resourceId: string, informationObjectId: string) {
        return !usedOutputObjects.value.has(`${resourceId}:${informationObjectId}`)
            && !endpointInformationService.isObjectInEndpoint(resourceId, informationObjectId);
    }

    return { isUnusedOutputField, isUnusedOutputObject };
}
