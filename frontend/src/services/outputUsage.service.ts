import { computed } from "vue";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";

// An output of a resource is a dead end when no flow carries it from that resource to another resource: another
// application, a table, or one of its own endpoints (dashboard, map, download, ...).
// The flow application (input) -> application (output) does not count, since its target is the resource itself.
// A script that reads it from the resource has a flow for it like any other part.
// What an api carries is unused when no flow goes through any of its connections for it. An object counts as used as
// well when one of its fields goes through on its own
export function useOutputUsageService() {
    const informationFlowStore = useInformationFlowStore();
    const connectionStore = useConnectionStore();
    const informationObjectStore = useInformationObjectStore();

    const usedOutputFields = computed(() => new Set(
        informationFlowStore.fieldFlows
            .filter(flow => flow.source.resourceId !== flow.target.resourceId)
            .map(flow => `${flow.source.resourceId}:${flow.informationFieldId}`)
    ));

    const usedOutputObjects = computed(() => new Set(
        informationFlowStore.objectFlows
            .filter(flow => flow.source.resourceId !== flow.target.resourceId)
            .map(flow => `${flow.source.resourceId}:${flow.informationObjectId}`)
    ));

    function isUnusedOutputField(resourceId: string, informationFieldId: string) {
        return !usedOutputFields.value.has(`${resourceId}:${informationFieldId}`);
    }

    function isUnusedOutputObject(resourceId: string, informationObjectId: string) {
        return !usedOutputObjects.value.has(`${resourceId}:${informationObjectId}`);
    }

    // Per api: 'field:<id>' and 'object:<id>' for what goes through one of its connections
    const usedThroughApis = computed(() => {
        const used = new Map<string, Set<string>>();
        function add(connectionId: string | null | undefined, keys: string[]) {
            const connection = connectionStore.getConnection(connectionId);
            if (connection?.kind !== 'api') return;
            const apiUsed = used.get(connection.apiId) ?? new Set<string>();
            keys.forEach(key => apiUsed.add(key));
            used.set(connection.apiId, apiUsed);
        }
        informationFlowStore.fieldFlows.forEach(flow => add(flow.connectionId, [`field:${flow.informationFieldId}`]));
        informationFlowStore.objectFlows.forEach(flow => add(flow.connectionId, [`object:${flow.informationObjectId}`]));
        return used;
    });

    function isUnusedInApi(apiId: string, kind: 'field' | 'object', informationId: string) {
        const used = usedThroughApis.value.get(apiId);
        if (!used) return true;
        if (used.has(`${kind}:${informationId}`)) return false;
        if (kind === 'field') return true;
        const fieldIds = informationObjectStore.getInformationObject(informationId)?.informationFieldIds ?? [];
        return !fieldIds.some(fieldId => used.has(`field:${fieldId}`));
    }

    return { isUnusedOutputField, isUnusedOutputObject, isUnusedInApi };
}
