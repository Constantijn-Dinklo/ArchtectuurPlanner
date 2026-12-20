import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";
import type { InformationPath, Kind } from "../types/resource.type";

// One piece of information that goes somewhere, with its flows, and for an object what goes along in it
export interface FlowItem {
    key: string;
    kind: Kind;
    informationId: string;
    label: string;
    flowIds: string[];
    children: FlowItem[];
}

// An object is sent with everything in it: each has a flow of its own, but they are shown and removed with the object
export function useFlowItemsService() {
    const informationFlowStore = useInformationFlowStore();
    const resourceStore = useResourceStore();

    // The flow of the object this one goes along with: from the object it is in here to the object it is in there,
    // through the same connection. Undefined for information that goes on its own
    function getCarryingFlow(flow: InformationFlow) {
        const from = resourceStore.getEntry(flow.source.entryId)?.parentEntryId;
        const to = resourceStore.getEntry(flow.target.entryId)?.parentEntryId;
        if (!from || !to) return undefined;
        return informationFlowStore.getFlowsOutOfEntry(from)
            .find(candidate => candidate.target.entryId === to && candidate.connectionId === flow.connectionId);
    }

    // The objects that go along the same way around information from this entry to a place in the object targetParentId
    // there, through the same connection
    function getObjectsAlong(sourceEntryId: string, targetParentId: string | null | undefined, connectionId: string | null): InformationPath {
        const from = resourceStore.getEntry(sourceEntryId)?.parentEntryId;
        if (!from || !targetParentId) return [];
        const along = informationFlowStore.getFlowsOutOfEntry(from)
            .find(candidate => candidate.target.entryId === targetParentId && candidate.connectionId === connectionId);
        return along ? getFlowPath(along) : [];
    }

    // What a flow brings, in the objects it goes along with
    function getFlowPath(flow: InformationFlow): InformationPath {
        const targetParentId = resourceStore.getEntry(flow.target.entryId)?.parentEntryId;
        return [...getObjectsAlong(flow.source.entryId, targetParentId, flow.connectionId), { kind: flow.kind, informationId: flow.informationId }];
    }

    // Flows as a tree, objects first. The same information that goes more than once is one item
    function getFlowItems(flows: InformationFlow[]): FlowItem[] {
        const alongWith = new Map<string | undefined, InformationFlow[]>();
        for (const flow of flows) {
            const carryingId = getCarryingFlow(flow)?.id;
            alongWith.set(carryingId, [...(alongWith.get(carryingId) ?? []), flow]);
        }

        function toItems(itemFlows: InformationFlow[], parentKey: string): FlowItem[] {
            const byInformation = new Map<string, InformationFlow[]>();
            itemFlows.forEach(flow => byInformation.set(flow.informationId, [...(byInformation.get(flow.informationId) ?? []), flow]));
            return [...byInformation].map(([informationId, same]) => {
                const kind = same[0]!.kind;
                const key = `${parentKey}${kind}:${informationId}`;
                return {
                    key,
                    kind,
                    informationId,
                    label: resourceStore.getInformationName(kind, informationId),
                    flowIds: same.map(flow => flow.id),
                    children: toItems(same.flatMap(flow => alongWith.get(flow.id) ?? []), `${key}/`)
                };
            }).sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'));
        }
        return toItems(alongWith.get(undefined) ?? [], '');
    }

    return { getCarryingFlow, getObjectsAlong, getFlowPath, getFlowItems };
}
