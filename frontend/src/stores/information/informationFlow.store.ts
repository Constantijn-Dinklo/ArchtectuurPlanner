import { defineStore } from "pinia";
import { computed, ref } from "vue";

import api from "../../helpers/axios";
import { mergeById, shareRequest } from "../../helpers/mergeById";
import type { DataSectionRef, Kind } from "../../types/resource.type";
import { useActionStore } from "../action.store";

export interface FlowEnd extends DataSectionRef {
    // The entry of the information itself, also when that is in an object
    entryId: string;
}

export interface InformationFlow {
    id: string;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: string;
    sourceInformationSection: FlowEnd;
    targetInformationSection: FlowEnd;

    // Null inside one resource, and from an application to its own endpoint
    connectionId: string | null;
}

interface PickedEntry {
    kind: Kind;
    informationId: string;
    entryId: string;
}
export type PickToSend =
    | PickedEntry & { type: 'send'; parentEntryId?: string; leaveOut?: string[] }
    | PickedEntry & { type: 'linkAgain' }
    | PickedEntry & { type: 'comesFrom' };

export interface PicksToSend {
    sourceInformationSection: DataSectionRef;
    targetInformationSection: DataSectionRef;
    // Without it: the connection between the two, made when there is none
    connectionId: string | null;
    picks: PickToSend[];
}

export interface ComesFrom {
    targetInformationSection: FlowEnd;
    sourceInformationSection: DataSectionRef;
    connectionId: string | null;
    // Only for an undecided connection: the kind it gets first
    chosenKind?: ChosenKind;
}

export type ChosenKind = { kind: 'api'; apiId: string } | { kind: 'unknown' };

export const useInformationFlowStore = defineStore('informationFlow', () => {
    const flows = ref<InformationFlow[]>([]);
    const actionStore = useActionStore();

    const fetchInformationFlows = shareRequest(async () => {
        const res = await api.get<InformationFlow[]>('/informationFlows');
        flows.value = mergeById(flows.value, res.data);
    });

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
    const byTarget = indexBy(flow => flow.targetInformationSection.resourceId);
    const bySource = indexBy(flow => flow.sourceInformationSection.resourceId);
    const byConnection = indexBy(flow => flow.connectionId);
    const byInformation = indexBy(flow => flow.informationId);
    const byTargetEntry = indexBy(flow => flow.targetInformationSection.entryId);
    const bySourceEntry = indexBy(flow => flow.sourceInformationSection.entryId);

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

    function getInformationFlows(informationId: string) {
        return byInformation.value.get(informationId) ?? [];
    }

    function moveFlowToConnection(flowId: string, connectionId: string) {
        return actionStore.run(() => api.patch(`/informationFlows/${flowId}`, { connectionId }));
    }

    function sendPicks(toSend: PicksToSend) {
        return actionStore.run(() => api.post('/informationFlows/sendPicks', toSend));
    }

    function comeFrom(request: ComesFrom) {
        return actionStore.run(() => api.post('/informationFlows/comesFrom', request));
    }

    function removeFlows(flowIds: string[]) {
        return actionStore.run(() => api.post('/informationFlows/remove', { flowIds }));
    }

    function removeFlowsBetween(sourceResourceId: string, targetResourceId: string) {
        return actionStore.run(() => api.post('/informationFlows/removeBetween', { sourceResourceId, targetResourceId }));
    }

    return { flows, getFlowsInto, getFlowsOutOf, getConnectionFlows, getFlowsIntoEntry, getFlowsOutOfEntry, getInformationFlows, fetchInformationFlows, moveFlowToConnection, sendPicks, comeFrom, removeFlows, removeFlowsBetween };
});
