import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import type { DataSection, DataSectionRef, Entry } from "../types/resource.type";
import type { Picked } from "../types/informationTree.types";
import { useInformationPickingService } from "./informationPicking.service";

export type InformationKind = 'field' | 'object';

export function useDataSectionInformationService() {
    const resourceStore = useResourceStore();
    const informationFlowStore = useInformationFlowStore();
    const pickingService = useInformationPickingService();

    function getArrivingFlows(entry: Entry): InformationFlow[] {
        return informationFlowStore.getFlowsIntoEntry(entry.entryId);
    }

    function getSplit(resourceId: string, dataSection: DataSection) {
        const entries = resourceStore.getLooseEntries(resourceId, dataSection);
        return {
            arrived: entries.filter(entry => getArrivingFlows(entry).length),
            withoutFlow: entries.filter(entry => !getArrivingFlows(entry).length)
        };
    }

    function getHoldingEntries(resourceId: string, dataSection: DataSection, informationId: string) {
        return resourceStore.getEntries(resourceId, dataSection).filter(entry => entry.informationId === informationId);
    }

    function getSenderIds(entry: Entry, seen = new Set<string>()): string[] {
        if (seen.has(entry.entryId)) return [];
        seen.add(entry.entryId);
        return getArrivingFlows(entry).flatMap(flow => {
            if (flow.sourceInformationSection.resourceId !== flow.targetInformationSection.resourceId) return [flow.sourceInformationSection.resourceId];
            const sourceEntry = resourceStore.getEntry(flow.sourceInformationSection.entryId);
            return sourceEntry ? getSenderIds(sourceEntry, seen) : [];
        });
    }

    function getOrigin(entry: Entry): string {
        const names = [...new Set(getSenderIds(entry))].map(id => resourceStore.getResource(id)?.name ?? 'Unknown');
        if (!names.length) return 'without a flow';
        return `from ${[names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')}`;
    }

    function describePlace(resourceId: string, dataSection: DataSection, entry: Entry): string {
        const parent = resourceStore.getEntry(entry.parentEntryId);
        if (!parent) return getOrigin(entry);
        const parentHint = getEntryHint(resourceId, dataSection, parent);
        const parentName = resourceStore.getInformationName('object', parent.informationId);
        return parentHint ? `in ${parentName} ${parentHint}` : `in ${parentName}`;
    }

    function getEntryHint(resourceId: string, dataSection: DataSection, { informationId, entryId }: Entry): string | undefined {
        const entries = getHoldingEntries(resourceId, dataSection, informationId);
        if (entries.length < 2) return undefined;
        const hints = entries.map(entry => describePlace(resourceId, dataSection, entry));
        const index = entries.findIndex(entry => entry.entryId === entryId);
        const same = hints.filter(hint => hint === hints[index]);
        if (same.length < 2) return hints[index];
        return `${hints[index]}, ${hints.slice(0, index + 1).filter(hint => hint === hints[index]).length}`;
    }

    function goesTo(entryId: string, to: DataSectionRef) {
        return informationFlowStore.getFlowsOutOfEntry(entryId).some(flow =>
            flow.targetInformationSection.resourceId === to.resourceId && flow.targetInformationSection.dataSection === to.dataSection
        );
    }

    function getPickNodes(from: DataSectionRef, to: DataSectionRef, fieldsOnly = false) {
        return pickingService.fromEntries(resourceStore.getLooseEntries(from.resourceId, from.dataSection), {
            isPresent: entry => goesTo(entry.entryId, to),
            fieldsOnly,
            hint: entry => getEntryHint(from.resourceId, from.dataSection, entry)
        });
    }

    async function addPicked(from: DataSectionRef, to: DataSectionRef, picked: Picked[]) {
        for (const { node, into, leaveOut } of picked) {
            const sourceInformationSection = { resourceId: from.resourceId, dataSection: from.dataSection, entryId: node.entryId };
            const parentEntryId = into?.entryId ? pickingService.getArrivalOf(into.entryId, to) : undefined;
            const isSaved = await resourceStore.addInformation(to.resourceId, to.dataSection, node.kind, {
                [node.kind === 'field' ? 'informationFieldId' : 'informationObjectId']: node.informationId,
                sourceInformationSection,
                parentEntryId,
                leaveOut: leaveOut.map(left => left.entryId)
            });
            if (!isSaved) return false;
        }
        return true;
    }

    return { getArrivingFlows, getSplit, getHoldingEntries, getEntryHint, getPickNodes, addPicked };
}
