import { defineStore } from "pinia";
import { computed, ref } from "vue";

import api from "../../helpers/axios";
import { mergeById, shareRequest } from "../../helpers/mergeById";
import type { DataSectionRef, Kind } from "../../types/resource.type";
import { useActionStore } from "../action.store";

// One end of a flow: an entry in a data section of a resource, e.g. { resourceId: <an application>, dataSection: 'output',
// entryId }. It is the entry of the information itself, also when that is in an object
export interface FlowEnd extends DataSectionRef {
    entryId: string;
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

// One thing that was picked. The type says what is done with it:
// - send: an entry of the source goes to the target. parentEntryId: the object there it arrives in; without it, it
//   arrives loose. leaveOut: entries in an object that stay behind, with what is in them
// - linkAgain: an entry of the target that nothing brings gets a flow from the source, that has the information already
// - comesFrom: an entry of the target that nothing brings comes from the source, that does not have it yet and gets it
// The last two say what the user saw: it is refused when that is no longer right
interface PickedEntry {
    kind: Kind;
    informationId: string;
    entryId: string;
}
export type PickToSend =
    | PickedEntry & { type: 'send'; parentEntryId?: string; leaveOut?: string[] }
    | PickedEntry & { type: 'linkAgain' }
    | PickedEntry & { type: 'comesFrom' };

// Everything picked at once, to go from one data section to another. Without a connection it goes through the one between
// the two (a table or file: that of its database or file location)
export interface PicksToSend {
    source: DataSectionRef;
    target: DataSectionRef;
    connectionId: string | null;
    picks: PickToSend[];
}

// "Comes from": an entry that nothing brings yet gets its information from a data section that does not have it yet.
// That data section gets the same information, with a flow from there into the entry. connectionId: the connection
// it goes through, when it comes from another resource. way: for a connection of which the way is not chosen yet, the
// way it is given first: one of the sender's apis, or unknown
export interface ComesFrom {
    target: FlowEnd;
    source: DataSectionRef;
    connectionId: string | null;
    way?: ChosenWay;
}

export type ChosenWay = { kind: 'api'; apiId: string } | { kind: 'unknown' };

export const useInformationFlowStore = defineStore('informationFlow', () => {
    const flows = ref<InformationFlow[]>([]);
    const actionStore = useActionStore();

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

    // Moves the flow to another connection between the same two resources, an object with everything in it
    function moveFlowToConnection(flowId: string, connectionId: string) {
        return actionStore.run(() => api.patch(`/informationFlows/${flowId}`, { connectionId }));
    }

    // All of them, or none when one is refused
    function sendPicks(toSend: PicksToSend) {
        return actionStore.run(() => api.post('/informationFlows/sendPicks', toSend));
    }

    function comeFrom(request: ComesFrom) {
        return actionStore.run(() => api.post('/informationFlows/comesFrom', request));
    }

    // Each goes with what went along in it
    function removeFlows(flowIds: string[]) {
        return actionStore.run(() => api.post('/informationFlows/remove', { flowIds }));
    }

    // Everything that goes from one resource to another, in this direction. The connection stays
    function removeFlowsBetween(sourceId: string, targetId: string) {
        return actionStore.run(() => api.post('/informationFlows/removeBetween', { sourceId, targetId }));
    }

    return { flows, getFlowsInto, getFlowsOutOf, getConnectionFlows, getFlowsIntoEntry, getFlowsOutOfEntry, getInformationFlows, fetchInformationFlows, moveFlowToConnection, sendPicks, comeFrom, removeFlows, removeFlowsBetween };
});
