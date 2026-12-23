import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useToast } from "primevue";

import api from "../../helpers/axios";
import { mergeById, shareRequest } from "../../helpers/mergeById";
import type { DataSection, Kind } from "../../types/resource.type";
import { refreshAfterChange, refreshWithApis } from "../../services/refresh";

// One end of a flow: an entry in a data section of a resource, e.g. { resourceId: <an application>, dataSection: 'output',
// entryId }. It is the entry of the information itself, also when that is in an object
export interface FlowEnd {
    resourceId: string;
    dataSection: DataSection;
    entryId: string;
}

// An end of a flow to make. Without an entry it leaves from the first one that has the information, and arrives at one
// that nothing brings yet, or a new one. parentEntryId: the object there it arrives in; without it, it arrives loose
export type FlowEndToAdd = Omit<FlowEnd, 'entryId'> & { entryId?: string, parentEntryId?: string | null };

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
    source: FlowEndToAdd;
    target: FlowEndToAdd;
    connectionId?: string | null;
    // Entries in an object that stay behind, with what is in them
    leaveOut?: string[];
}

// "Comes from": an entry that nothing brings yet gets its information from a data section that does not have it yet.
// That data section gets the same information, with a flow from there into the entry. connectionId: the connection
// it goes through, when it comes from another resource. way: for a connection of which the way is not chosen yet, the
// way it is given first: one of the sender's apis, or unknown
export interface ComesFrom {
    target: FlowEnd;
    source: { resourceId: string; dataSection: DataSection };
    connectionId: string | null;
    way?: ChosenWay;
}

export type ChosenWay = { kind: 'api'; apiId: string } | { kind: 'unknown' };

export const useInformationFlowStore = defineStore('informationFlow', () => {
    const flows = ref<InformationFlow[]>([]);
    const toast = useToast();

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
    const byTargetEntry = indexBy(flow => flow.target.entryId);
    const bySourceEntry = indexBy(flow => flow.source.entryId);

    function getFlowsInto(resourceId: string) {
        return byTarget.value.get(resourceId) ?? [];
    }

    function getFlowsOutOf(resourceId: string) {
        return bySource.value.get(resourceId) ?? [];
    }

    function getConnectionFlows(connectionId: string) {
        return byConnection.value.get(connectionId) ?? [];
    }

    function getFlowsIntoEntry(entryId: string) {
        return byTargetEntry.value.get(entryId) ?? [];
    }

    function getFlowsOutOfEntry(entryId: string) {
        return bySourceEntry.value.get(entryId) ?? [];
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

    async function comeFrom(request: ComesFrom) {
        try {
            await api.post('/informationFlows/comesFrom', request);
            // Through an api, what is copied is added to the api as well; a connection without a way gets the chosen one
            await refreshWithApis();
        }
        catch (error: any) {
            toast.add({ severity: 'warn', summary: error.response?.data?.error ?? 'Could not say where it comes from', life: 3000 });
        }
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

    return { flows, getFlowsInto, getFlowsOutOf, getConnectionFlows, getFlowsIntoEntry, getFlowsOutOfEntry, getInformationFlows, fetchInformationFlows, setFlowConnection, addFlow, comeFrom, removeFlows };
});
