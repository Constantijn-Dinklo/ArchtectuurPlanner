import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import type { DataSection, Entry } from "../types/resource.type";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import type { InformationOption } from "../types/connectionEnd.types";

export type InformationKind = 'field' | 'object';

// A note on a row of information: a warning that it does not get where it should, or that nothing uses it
export interface RowNote {
    text: string;
    tone: 'warning' | 'unused';
}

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

    // The flow that brings this entry its information, if there is one
    function getArrivingFlow(entry: Entry): InformationFlow | undefined {
        return informationFlowStore.getFlowsIntoEntry(entry.entryId)[0];
    }

    // What is loose in the data section, split in what arrived through a flow and what is there without one. What is in an
    // object is shown in the object
    function getSplit(resourceId: string, dataSection: DataSection) {
        const entries = resourceStore.getLooseEntries(resourceId, dataSection);
        return {
            arrived: entries.filter(entry => getArrivingFlow(entry)),
            withoutFlow: entries.filter(entry => !getArrivingFlow(entry))
        };
    }

    // The entries in the data section that have this information, loose or in an object
    function getHoldingEntries(resourceId: string, dataSection: DataSection, informationId: string) {
        return resourceStore.getEntries(resourceId, dataSection).filter(entry => entry.informationId === informationId);
    }

    // Where the information of an entry came from: the resource that sent it, also when it was forwarded inside this one
    function getOrigin(entry: Entry): string {
        const flow = getArrivingFlow(entry);
        if (!flow) return 'without a flow';
        if (flow.source.resourceId !== flow.target.resourceId) return `from ${resourceStore.getResource(flow.source.resourceId)?.name ?? 'Unknown'}`;
        const source = resourceStore.getEntry(flow.source.entryId);
        return source ? getOrigin(source) : 'without a flow';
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

    // The entries a piece of information can be picked from, as options. One option per entry that has it, with where
    // each came from when there are several. isPicked: whether that entry already goes where it is picked for. An object
    // of which not everything goes there yet can be picked again: that sends the rest. goesAlong: whether something in the
    // object can go there with it, by default everything
    function getEntryOptions(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string, isPicked: (entryId: string) => boolean, goesAlong: (object: Entry, within: Entry) => boolean = () => true): InformationOption[] {
        const name = resourceStore.getInformationName(kind, informationId);
        return getHoldingEntries(resourceId, dataSection, informationId).map(entry => {
            const picked = isPicked(entry.entryId);
            const isPartly = picked && !resourceStore.getEntriesWithin(entry.entryId).every(within => isPicked(within.entryId) || !goesAlong(entry, within));
            const details = [getEntryHint(resourceId, dataSection, entry), isPartly ? 'send what is new in it' : undefined].filter(Boolean);
            return {
                id: informationId,
                entryId: entry.entryId,
                label: details.length ? `${name} (${details.join(', ')})` : name,
                disabled: picked && !isPartly
            };
        });
    }

    // Everything that can be picked out of a data section (from) for another one that needs no connection to it (to): an
    // output from its input, an endpoint from the output of its application. Also what is in its objects, on its own
    function getSourceOptions(from: { resourceId: string, dataSection: DataSection }, to: { resourceId: string, dataSection: DataSection }, kind: InformationKind): InformationOption[] {
        const { fieldIds, objectIds } = resourceStore.getDataSection(from.resourceId, from.dataSection);
        return (kind === 'object' ? objectIds : fieldIds)
            .flatMap(id => getEntryOptions(from.resourceId, from.dataSection, kind, id, entryId =>
                informationFlowStore.getFlowsOutOfEntry(entryId).some(flow =>
                    flow.target.resourceId === to.resourceId && flow.target.dataSection === to.dataSection
                )
            ))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    // A warning for information that nothing brings into the data section. Information that a flow brings is fine, wherever
    // it comes from, so only the first place in a chain can warn. There it is fine when the resource is the source of
    // the information; without a source it warns that it has none, otherwise that nothing brings it here
    function getMissingFlowNote(resourceId: string, entry: Entry): RowNote | undefined {
        if (getArrivingFlow(entry)) return undefined;
        const source = entry.kind === 'field'
            ? informationFieldStore.getInformationField(entry.informationId)?.source
            : informationObjectStore.getInformationObject(entry.informationId)?.source;
        if (!source) return { text: 'No source: choose where it comes from in the data catalogue', tone: 'warning' };
        if ((source.componentId ?? source.resourceId) === resourceId) return undefined;
        const sourceName = resourceStore.getResource(source.componentId ?? source.resourceId)?.name ?? 'its source';
        return { text: `Nothing brings it here from ${sourceName}`, tone: 'warning' };
    }

    return { getArrivingFlow, getSplit, getHoldingEntries, getEntryHint, getEntryOptions, getSourceOptions, getMissingFlowNote };
}
