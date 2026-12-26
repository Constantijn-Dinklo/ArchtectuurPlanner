import { useResourceStore } from "../stores/resources/resource.store";
import { getDataSectionRule, type DataSection, type Entry, type InformationItem } from "../types/resource.type";
import type { RowNote } from "../types/informationTree.types";
import { useDataSectionInformationService } from "./dataSectionInformation.service";
import { useInformationTransferService } from "./informationTransfer.service";
import { useOutputUsageService } from "./outputUsage.service";

// What is wrong with information in a data section. The details and the canvas both ask here, so they never disagree.
// error (red): it does not get here the way it should. warning (yellow): worth a look, e.g. it has no source or
// nothing uses it
export function useInformationNotesService() {
    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const informationTransferService = useInformationTransferService();
    const outputUsageService = useOutputUsageService();

    // About the entry itself: nothing brings it here, it comes through an api that does not send it, or it is only
    // there to be sent (an output, what an external element provides) and goes nowhere
    function getOwnNote(resourceId: string, dataSection: DataSection, entry: Entry): RowNote | undefined {
        const missingFlow = dataSectionInformationService.getMissingFlowNote(resourceId, dataSection, entry);
        if (missingFlow) return missingFlow;
        // Each flow on its own, so a broken one is not hidden behind one that is fine
        const unsentFlow = dataSectionInformationService.getArrivingFlows(entry).find(flow => !informationTransferService.isSentByApi(flow));
        if (unsentFlow) {
            const sourceName = resourceStore.getResource(unsentFlow.source.resourceId)?.name ?? 'another part';
            return { text: `Sent from ${sourceName} through an API that does not send it`, tone: 'error' };
        }
        const resource = resourceStore.getResource(resourceId);
        const rule = resource && getDataSectionRule(resource.type, dataSection);
        if (rule?.sends && !rule.receives && outputUsageService.isUnusedEntry(resourceId, entry)) {
            return { text: 'Not used by any other resource', tone: 'warning' };
        }
        return undefined;
    }

    // With what is in an object: a note about something in it also shows on the object, so it is seen without opening
    // it. An error comes before a warning, and the object's own note before one of something in it
    function getNote(resourceId: string, dataSection: DataSection, entry: Entry): RowNote | undefined {
        const own = getOwnNote(resourceId, dataSection, entry);
        if (own?.tone === 'error') return own;
        const childNotes = resourceStore.getChildEntries(entry.entryId).flatMap(child => {
            const note = getNote(resourceId, dataSection, child);
            const name = resourceStore.getInformationName(child.kind, child.informationId);
            return note ? [{ text: `${name}: ${note.text}`, tone: note.tone }] : [];
        });
        return childNotes.find(note => note.tone === 'error') ?? own ?? childNotes[0];
    }

    // The worst of several notes, e.g. for information that is in a data section more than once
    function getWorst(notes: (RowNote | undefined)[]): RowNote | undefined {
        return notes.find(note => note?.tone === 'error') ?? notes.find(note => !!note);
    }

    // How the canvas marks the information in a data section: the same notes as in the details. Information that is in
    // the data section more than once shows the worst
    function getMarkOf(resourceId: string, dataSection: DataSection) {
        return (item: InformationItem) => {
            const note = getWorst(item.entries.map(entry => getNote(resourceId, dataSection, entry)));
            return note && { tone: note.tone, title: note.text };
        };
    }

    return { getOwnNote, getNote, getMarkOf };
}
