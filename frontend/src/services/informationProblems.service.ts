import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useResourceStore } from "../stores/resources/resource.store";
import type { InformationProblem, ProblemKind, ProblemSeverity } from "../types/informationProblem.types";
import { canArriveIn, getDataSectionRule, type DataSection, type Entry, type InformationItem } from "../types/resource.type";
import { useInformationTransferService } from "./informationTransfer.service";
import { useOutputUsageService } from "./outputUsage.service";

// The only place that says how severe a problem is
const SEVERITIES: Record<ProblemKind, ProblemSeverity> = {
    notBrought: 'error',
    noSource: 'warning',
    notCarried: 'error',
    notUsed: 'warning'
};

// Errors before warnings; problems that are equally severe keep their order
function worstFirst(problems: InformationProblem[]) {
    return [...problems].sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
}

// The colour of a place: an error is never hidden behind a warning
export function getWorstSeverity(problems: InformationProblem[]): ProblemSeverity | undefined {
    return worstFirst(problems)[0]?.severity;
}

// All of them, one per line; undefined when there are none
export function getProblemsText(problems: InformationProblem[]): string | undefined {
    return [...new Set(problems.map(problem => problem.text))].join('\n') || undefined;
}

// What is wrong with information. The details and the canvas both ask here, so they never disagree
export function useInformationProblemsService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();
    const informationTransferService = useInformationTransferService();
    const outputUsageService = useOutputUsageService();

    function getSource({ kind, informationId }: Entry) {
        return kind === 'field'
            ? informationFieldStore.getInformationField(informationId)?.source
            : informationObjectStore.getInformationObject(informationId)?.source;
    }

    // What is wrong with the entry itself: every problem it has, not only the first
    function getOwnProblems(resourceId: string, dataSection: DataSection, entry: Entry): InformationProblem[] {
        const toProblem = (kind: ProblemKind, text: string): InformationProblem =>
            ({ kind, severity: SEVERITIES[kind], place: { resourceId, dataSection, entryId: entry.entryId }, text });
        const problems: InformationProblem[] = [];
        const arrivingFlows = informationFlowStore.getFlowsIntoEntry(entry.entryId);
        const type = resourceStore.getResource(resourceId)?.type;

        // What a flow brings is fine, wherever it comes from, so only the first place in a chain can have this problem.
        // At its source nothing has to bring it, and nothing can where no flow can arrive (what an external element
        // provides). There only the source can be missing
        if (!arrivingFlows.length) {
            const source = getSource(entry);
            if (!source) {
                problems.push(toProblem('noSource', 'No source: choose where it comes from in the data catalogue'));
            }
            else if (source.resourceId !== resourceId && type && canArriveIn(type, dataSection)) {
                const sourceName = resourceStore.getResource(source.resourceId)?.name ?? 'its source';
                problems.push(toProblem('notBrought', `Nothing brings it here from ${sourceName}`));
            }
        }

        // Each flow on its own, so a broken one is not hidden behind one that is fine
        for (const flow of arrivingFlows.filter(flow => !informationTransferService.isSentByApi(flow))) {
            const senderName = resourceStore.getResource(flow.source.resourceId)?.name ?? 'another part';
            problems.push(toProblem('notCarried', `Sent from ${senderName} through an API that does not send it`));
        }

        // Only where information is there to be sent: an output, or what an external element provides
        const rule = type && getDataSectionRule(type, dataSection);
        if (rule?.sends && !rule.receives && outputUsageService.isUnusedEntry(resourceId, entry)) {
            problems.push(toProblem('notUsed', 'Not used by any other resource'));
        }

        return problems;
    }

    // Its own problems and those of everything in it here, at any depth, so they are seen without opening the object
    function getEntryProblems(resourceId: string, dataSection: DataSection, entry: Entry): InformationProblem[] {
        const inObject = resourceStore.getChildEntries(entry.entryId).flatMap(child => {
            const name = resourceStore.getInformationName(child.kind, child.informationId);
            return getEntryProblems(resourceId, dataSection, child).map(problem => ({ ...problem, text: `${name}: ${problem.text}` }));
        });
        return worstFirst([...getOwnProblems(resourceId, dataSection, entry), ...inObject]);
    }

    // For the canvas, where information that is in the data section more than once is one item
    function getItemProblems(resourceId: string, dataSection: DataSection, item: InformationItem): InformationProblem[] {
        const problems = item.entries.flatMap(entry => getEntryProblems(resourceId, dataSection, entry));
        // Those of the information itself before those of what is in it, also when they are of different entries
        const isOwn = (problem: InformationProblem) => item.entries.some(entry => entry.entryId === problem.place.entryId);
        return worstFirst([...problems.filter(isOwn), ...problems.filter(problem => !isOwn(problem))]);
    }

    return { getEntryProblems, getItemProblems };
}
