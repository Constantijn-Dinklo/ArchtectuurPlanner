import { defineStore } from "pinia";
import { computed, ref } from "vue";

import api from "../../helpers/axios";
import { mergeById, shareRequest } from "../../helpers/mergeById";
import type { DataSection, Kind } from "../../types/resource.type";
import { refreshAfterChange } from "../../services/refresh";

// One end of a flow: a data section of a resource, e.g. { resourceId: <an application>, dataSection: 'output' }
export interface FlowEnd {
    resourceId: string;
    dataSection: DataSection;
}

// One piece of information moving from one data section to another, through one connection. A flow inside one
// resource (from its input to its output) has the same resource on both ends, and no connection
export interface InformationFlow {
    id: string;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: string;
    source: FlowEnd;
    target: FlowEnd;

    connectionId: string | null;
}

export interface FlowToAdd {
    kind: Kind;
    informationId: string;
    // Both ends name their data section: it is never worked out afterwards
    source: FlowEnd;
    target: FlowEnd;
    connectionId?: string | null;
}

export const useInformationFlowStore = defineStore('informationFlow', () => {
    const flows = ref<InformationFlow[]>([]);

    const fetchInformationFlows = shareRequest(async () => {
        const res = await api.get<InformationFlow[]>('/informationFlows');
        flows.value = mergeById(flows.value, res.data);
    });

    // Built once per change of the flows, so a lookup never walks all flows
    function indexBy(key: (flow: InformationFlow) => string | null) {
        return computed(() => {
            const map = new Map<string, InformationFlow[]>();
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
    const byTarget = indexBy(flow => flow.target.resourceId);
    const bySource = indexBy(flow => flow.source.resourceId);
    const byConnection = indexBy(flow => flow.connectionId);
    const byInformation = indexBy(flow => flow.informationId);

    function getFlowsInto(resourceId: string) {
        return byTarget.value.get(resourceId) ?? [];
    }

    function getFlowsOutOf(resourceId: string) {
        return bySource.value.get(resourceId) ?? [];
    }

    function getConnectionFlows(connectionId: string) {
        return byConnection.value.get(connectionId) ?? [];
    }

    // The route of one piece of information: every flow of the field or object itself
    function getInformationFlows(informationId: string) {
        return byInformation.value.get(informationId) ?? [];
    }

    // Moves the flow to another connection between the same two resources
    async function setFlowConnection(flowId: string, connectionId: string) {
        const res = await api.patch<InformationFlow>(`/informationFlows/${flowId}`, { connectionId });
        const flow = flows.value.find(existing => existing.id === flowId);
        if(flow) Object.assign(flow, res.data);
    }

    // Adding or removing a flow by hand also changes the receiver (the inputs of an application, the columns of
    // a table, what an external element receives) and can make a connection: refreshAfterChange reloads those
    // Information one resource receives from another. Without a connection it goes through one between the two
    async function addFlow(flow: FlowToAdd) {
        await api.post('/informationFlows', flow);
        await refreshAfterChange();
    }

    async function removeFlows(flowIds: string[]) {
        try {
            for (const flowId of flowIds) {
                await api.delete(`/informationFlows/${flowId}`);
            }
        }
        finally {
            await refreshAfterChange();
        }
    }

    return { flows, getFlowsInto, getFlowsOutOf, getConnectionFlows, getInformationFlows, fetchInformationFlows, setFlowConnection, addFlow, removeFlows };
});
