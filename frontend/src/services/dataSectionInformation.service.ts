import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { canArriveIn, type DataSection, type Entry } from "../types/resource.type";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import type { RowNote } from "../types/informationTree.types";
import type { Picked } from "../types/informationTree.types";
import { useInformationPickingService } from "./informationPicking.service";

export type InformationKind = 'field' | 'object';

export type { RowNote } from "../types/informationTree.types";

// What is in a data section of a resource and how it got there. Information arrives in a data section through a flow
// that ends there: from another resource, or from another data section of the resource itself (an application or
// script forwards from its input to its output). Everything else in the data section is there without a flow: made
// there, or no longer brought there.
// A flow knows the data section it goes into, so this works the same for every type
export function useDataSectionInformationService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();
    const pickingService = useInformationPickingService();

    // The flows that bring this entry its information: none, one, or more when it arrives from more than one place
    function getArrivingFlows(entry: Entry): InformationFlow[] {
        return informationFlowStore.getFlowsIntoEntry(entry.entryId);
    }

    // What is loose in the data section, split in what arrived through a flow and what is there without one. What is in an
    // object is shown in the object
    function getSplit(resourceId: string, dataSection: DataSection) {
        const entries = resourceStore.getLooseEntries(resourceId, dataSection);
        return {
            arrived: entries.filter(entry => getArrivingFlows(entry).length),
            withoutFlow: entries.filter(entry => !getArrivingFlows(entry).length)
        };
    }

    // The entries in the data section that have this information, loose or in an object
    function getHoldingEntries(resourceId: string, dataSection: DataSection, informationId: string) {
        return resourceStore.getEntries(resourceId, dataSection).filter(entry => entry.informationId === informationId);
    }

    // The ids of the resources that sent the information of an entry, also when it was forwarded inside this one
    function getSenderIds(entry: Entry, seen = new Set<string>()): string[] {
        if (seen.has(entry.entryId)) return [];
        seen.add(entry.entryId);
        return getArrivingFlows(entry).flatMap(flow => {
            if (flow.source.resourceId !== flow.target.resourceId) return [flow.source.resourceId];
            const source = resourceStore.getEntry(flow.source.entryId);
            return source ? getSenderIds(source, seen) : [];
        });
    }

    // Where the information of an entry came from, e.g. "from App A and App C": each sender once
    function getOrigin(entry: Entry): string {
        const names = [...new Set(getSenderIds(entry))].map(id => resourceStore.getResource(id)?.name ?? 'Unknown');
        if (!names.length) return 'without a flow';
        return `from ${[names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')}`;
    }

    // What sets an entry apart: the object it is in, or where a loose one came from
    function describePlace(resourceId: string, dataSection: DataSection, entry: Entry): string {
        const parent = resourceStore.getEntry(entry.parentEntryId);
        if (!parent) return getOrigin(entry);
        const parentHint = getEntryHint(resourceId, dataSection, parent);
        const parentName = resourceStore.getInformationName('object', parent.informationId);
        return parentHint ? `in ${parentName} ${parentHint}` : `in ${parentName}`;
    }

    // Tells the entries that have the same information apart; undefined when there is only one. Two with the same hint
    // are numbered
    function getEntryHint(resourceId: string, dataSection: DataSection, { informationId, entryId }: Entry): string | undefined {
        const entries = getHoldingEntries(resourceId, dataSection, informationId);
        if (entries.length < 2) return undefined;
        const hints = entries.map(entry => describePlace(resourceId, dataSection, entry));
        const index = entries.findIndex(entry => entry.entryId === entryId);
        const same = hints.filter(hint => hint === hints[index]);
        if (same.length < 2) return hints[index];
        return `${hints[index]}, ${hints.slice(0, index + 1).filter(hint => hint === hints[index]).length}`;
    }

    // Whether the entry already goes to the data section
    function goesTo(entryId: string, to: { resourceId: string, dataSection: DataSection }) {
        return informationFlowStore.getFlowsOutOfEntry(entryId).some(flow =>
            flow.target.resourceId === to.resourceId && flow.target.dataSection === to.dataSection
        );
    }

    // What can be picked out of a data section (from) for another one that needs no connection to it (to): an output from
    // its input, an endpoint from the output of its application
    function getPickNodes(from: { resourceId: string, dataSection: DataSection }, to: { resourceId: string, dataSection: DataSection }, fieldsOnly = false) {
        return pickingService.fromEntries(resourceStore.getLooseEntries(from.resourceId, from.dataSection), {
            isPresent: entry => goesTo(entry.entryId, to),
            fieldsOnly,
            hint: entry => getEntryHint(from.resourceId, from.dataSection, entry)
        });
    }

    // Gives each picked one a flow from there; what goes in an object that is already there arrives in it
    async function addPicked(from: { resourceId: string, dataSection: DataSection }, to: { resourceId: string, dataSection: DataSection }, picked: Picked[]) {
        for (const { node, into, leaveOut } of picked) {
            const source = { resourceId: from.resourceId, dataSection: from.dataSection, entryId: node.entryId };
            const parentEntryId = into?.entryId ? pickingService.getArrivalOf(into.entryId, to) : undefined;
            await resourceStore.addInformation(to.resourceId, to.dataSection, node.kind, {
                [node.kind === 'field' ? 'informationFieldId' : 'informationObjectId']: node.informationId,
                source,
                parentEntryId,
                leaveOut: leaveOut.map(left => left.entryId)
            });
        }
    }

    // A note for information that nothing brings into the data section. Information that a flow brings is fine, wherever
    // it comes from, so only the first place in a chain can warn. There it is fine when the resource is the source of
    // the information; without a source it warns that it has none, otherwise it is an error that nothing brings it here.
    // Not where nothing can flow into (what an external element provides): there only the source can be missing
    function getMissingFlowNote(resourceId: string, dataSection: DataSection, entry: Entry): RowNote | undefined {
        if (getArrivingFlows(entry).length) return undefined;
        const source = entry.kind === 'field'
            ? informationFieldStore.getInformationField(entry.informationId)?.source
            : informationObjectStore.getInformationObject(entry.informationId)?.source;
        if (!source) return { text: 'No source: choose where it comes from in the data catalogue', tone: 'warning' };
        if (source.resourceId === resourceId) return undefined;
        const resource = resourceStore.getResource(resourceId);
        if (resource && !canArriveIn(resource.type, dataSection)) return undefined;
        const sourceName = resourceStore.getResource(source.resourceId)?.name ?? 'its source';
        return { text: `Nothing brings it here from ${sourceName}`, tone: 'error' };
    }

    return { getArrivingFlows, getSplit, getHoldingEntries, getEntryHint, getPickNodes, addPicked, getMissingFlowNote };
}
