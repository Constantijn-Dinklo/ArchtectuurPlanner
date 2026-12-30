import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";
import type { InformationPath, Kind } from "../types/resource.type";

export interface FlowItem {
    key: string;
    kind: Kind;
    informationId: string;
    label: string;
    flowIds: string[];
    children: FlowItem[];
}

export function useFlowItemsService() {
    const informationFlowStore = useInformationFlowStore();
    const resourceStore = useResourceStore();

    function getCarryingFlow(flow: InformationFlow) {
        const from = resourceStore.getEntry(flow.sourceInformationSection.entryId)?.parentEntryId;
        const to = resourceStore.getEntry(flow.targetInformationSection.entryId)?.parentEntryId;
        if (!from || !to) return undefined;
        return informationFlowStore.getFlowsOutOfEntry(from)
            .find(candidate => candidate.targetInformationSection.entryId === to && candidate.connectionId === flow.connectionId);
    }

    function getObjectsAlong(sourceEntryId: string, targetParentId: string | null | undefined, connectionId: string | null): InformationPath {
        const from = resourceStore.getEntry(sourceEntryId)?.parentEntryId;
        if (!from || !targetParentId) return [];
        const along = informationFlowStore.getFlowsOutOfEntry(from)
            .find(candidate => candidate.targetInformationSection.entryId === targetParentId && candidate.connectionId === connectionId);
        return along ? getFlowPath(along) : [];
    }

    function getFlowPath(flow: InformationFlow): InformationPath {
        const targetParentId = resourceStore.getEntry(flow.targetInformationSection.entryId)?.parentEntryId;
        return [...getObjectsAlong(flow.sourceInformationSection.entryId, targetParentId, flow.connectionId), { kind: flow.kind, informationId: flow.informationId }];
    }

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
