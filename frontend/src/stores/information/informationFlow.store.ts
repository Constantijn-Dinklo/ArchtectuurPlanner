import { defineStore } from "pinia";
import { computed, ref } from "vue";

import api from "../../helpers/axios";
import { mergeById, shareRequest } from "../../helpers/mergeById";
import type { PartType } from "../../types/connection.types";
import { refreshAfterChange } from "../../services/refresh";

// One piece of information moving from a source to a target, through one connection. Only a flow inside one
// resource (from its input to its output) has no connection
export interface ResourceFlow {
    id: string;
    sourceResourceId: string;
    sourceResourceType: PartType;
    targetResourceId: string;
    targetResourceType: PartType;

    connectionId: string | null;
}

export interface FieldFlow extends ResourceFlow {
    informationFieldId: string;
}

export interface ObjectFlow extends ResourceFlow {
    informationObjectId: string;
}

export interface FlowToAdd {
    kind: 'field' | 'object';
    informationId: string;
    sourceResourceId: string;
    targetResourceId: string;
    connectionId?: string | null;
}

interface GetInformationFlowsResponse {
    fieldFlows: FieldFlow[];
    objectFlows: ObjectFlow[];
}

export const useInformationFlowStore = defineStore('informationFlow', () => {
    const fieldFlows = ref<FieldFlow[]>([]);
    const objectFlows = ref<ObjectFlow[]>([]);

    const fetchInformationFlows = shareRequest(async () => {
        const res = await api.get<GetInformationFlowsResponse>('/informationFlows');
        fieldFlows.value = mergeById(fieldFlows.value, res.data.fieldFlows);
        objectFlows.value = mergeById(objectFlows.value, res.data.objectFlows);
    });

    const flows = computed<(FieldFlow | ObjectFlow)[]>(() => [...fieldFlows.value, ...objectFlows.value]);

    // Built once per change of the flows, so a lookup never walks all flows
    function indexBy(key: (flow: FieldFlow | ObjectFlow) => string | null) {
        return computed(() => {
            const map = new Map<string, (FieldFlow | ObjectFlow)[]>();
            for (const flow of flows.value) {
                const id = key(flow);
                if (!id) continue;
                const list = map.get(id);
                if (list) list.push(flow);
                else map.set(id, [flow]);
            }
            return map;
        });
    }
    const byTarget = indexBy(flow => flow.targetResourceId);
    const bySource = indexBy(flow => flow.sourceResourceId);
    const byConnection = indexBy(flow => flow.connectionId);

    function getFlowsInto(resourceId: string) {
        return byTarget.value.get(resourceId) ?? [];
    }

    function getFlowsOutOf(resourceId: string) {
        return bySource.value.get(resourceId) ?? [];
    }

    function getConnectionFlows(connectionId: string) {
        return byConnection.value.get(connectionId) ?? [];
    }

    // Moves the flow to another connection between the same two resources
    async function setFlowConnection(kind: 'field' | 'object', flowId: string, connectionId: string) {
        const res = await api.patch<ResourceFlow>(`/informationFlows/${kind === 'field' ? 'fields' : 'objects'}/${flowId}`, { connectionId });
        const flows: ResourceFlow[] = kind === 'field' ? fieldFlows.value : objectFlows.value;
        const flow = flows.find(existing => existing.id === flowId);
        if(flow) Object.assign(flow, res.data);
    }

    // Adding or removing a flow by hand also changes the receiver (the inputs of an application, the columns of
    // a table, what an external element receives) and can make a connection: refreshAfterChange reloads those
    // Information one resource receives from another. Without a connection it goes through one between the two
    async function addFlow(flow: FlowToAdd) {
        await api.post('/informationFlows', flow);
        await refreshAfterChange();
    }

    async function removeFlows(flows: { kind: 'field' | 'object', id: string }[]) {
        try {
            for (const flow of flows) {
                await api.delete(`/informationFlows/${flow.kind === 'field' ? 'fields' : 'objects'}/${flow.id}`);
            }
        }
        finally {
            await refreshAfterChange();
        }
    }

    return { fieldFlows, objectFlows, flows, getFlowsInto, getFlowsOutOf, getConnectionFlows, fetchInformationFlows, setFlowConnection, addFlow, removeFlows };
});
