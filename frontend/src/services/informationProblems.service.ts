import { computed } from "vue";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { getConnectionKindInfo, type Connection } from "../types/connection.types";
import type { ArrowProblem, ArrowProblemKind, InformationProblem, ProblemKind, ProblemSeverity } from "../types/informationProblem.types";
import { canArriveIn, getDataSectionRule, type DataSection, type Entry, type InformationItem } from "../types/resource.type";
import { useCanvasEndService } from "./canvasEnd.service";
import { useFlowItemsService } from "./flowItems.service";
import { useInformationTransferService } from "./informationTransfer.service";
import { useOutputUsageService } from "./outputUsage.service";

// The only place that says how severe a problem is
const SEVERITIES: Record<ProblemKind, ProblemSeverity> = {
    notBrought: 'error',
    noSource: 'warning',
    notCarried: 'error',
    notUsed: 'warning',
    unknownWay: 'warning',
    nothingSent: 'warning'
};

// Errors before warnings; problems that are equally severe keep their order
function worstFirst<T extends { severity: ProblemSeverity }>(problems: T[]): T[] {
    return [...problems].sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
}

// The colour of a place or an arrow: an error is never hidden behind a warning
export function getWorstSeverity(problems: { severity: ProblemSeverity }[]): ProblemSeverity | undefined {
    return worstFirst(problems)[0]?.severity;
}

// All of them, one per line; undefined when there are none
export function getProblemsText(problems: InformationProblem[]): string | undefined {
    return [...new Set(problems.map(problem => problem.text))].join('\n') || undefined;
}

// What is wrong with information and with the arrows it goes over. The details and the canvas both ask here, so they never disagree
export function useInformationProblemsService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const { getVisibleEndId } = useCanvasEndService();
    const { getCarryingFlow, getFlowPath } = useFlowItemsService();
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

    // <-- Arrows on the canvas -->

    // What is wrong with the way a flow goes
    function getWayProblem(flow: InformationFlow): 'notCarried' | 'unknownWay' | undefined {
        if (!informationTransferService.isSentByApi(flow)) return 'notCarried';
        if (connectionStore.getConnection(flow.connectionId)?.kind === 'unknown') return 'unknownWay';
        return undefined;
    }

    // What has each problem on one arrow
    interface OnArrow {
        notCarried: InformationFlow[];
        unknownWay: InformationFlow[];
        nothingSent: Connection[];
    }

    const toArrowKey = (sourceId: string, targetId: string) => `${sourceId}>${targetId}`;

    // The flows and connections with a problem per arrow, worked out once per change instead of once per arrow. Each is
    // on the arrow between the visible ends of its own ends, by the same rule as the arrow itself (a script at its application while
    // scripts are hidden, a file at its file location while files are hidden)
    const problemsPerArrow = computed(() => {
        const arrows = new Map<string, OnArrow>();
        const getOnArrow = (sourceId: string, targetId: string) => {
            const key = toArrowKey(getVisibleEndId(sourceId), getVisibleEndId(targetId));
            const onArrow = arrows.get(key) ?? { notCarried: [], unknownWay: [], nothingSent: [] };
            arrows.set(key, onArrow);
            return onArrow;
        };
        for (const flow of informationFlowStore.flows) {
            const kind = getWayProblem(flow);
            if (kind) getOnArrow(flow.source.resourceId, flow.target.resourceId)[kind].push(flow);
        }
        const usedConnectionIds = new Set(informationFlowStore.flows.map(flow => flow.connectionId));
        for (const connection of connectionStore.connections) {
            if (!usedConnectionIds.has(connection.id)) getOnArrow(connection.source.id, connection.target.id).nothingSent.push(connection);
        }
        return arrows;
    });

    // The names of the information of these flows, objects first. What goes along in an object that is named as well is
    // left out; a part that has the problem while its object does not is named with the way to it
    function getAffectedNames(flows: InformationFlow[]) {
        const flowIds = new Set(flows.map(flow => flow.id));
        const names = flows
            .filter(flow => !flowIds.has(getCarryingFlow(flow)?.id ?? ''))
            .sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'))
            .map(flow => getFlowPath(flow)
                .map(({ kind, informationId }) => `${kind === 'object' ? '▱ ' : ''}${resourceStore.getInformationName(kind, informationId)}`)
                .join(': '));
        return [...new Set(names)];
    }

    // How a connection goes, e.g. "API · /customers"
    function getConnectionName(connection: Connection) {
        const way = connection.kind === 'api' ? apiStore.getApi(connection.apiId)?.url : connection.description;
        return [getConnectionKindInfo(connection.kind).label, way].filter(Boolean).join(' · ');
    }

    // What is wrong on the arrow from the source to the target. Its colour and its details both come from here
    function getArrowProblems(sourceId: string, targetId: string): ArrowProblem[] {
        const onArrow = problemsPerArrow.value.get(toArrowKey(sourceId, targetId));
        if (!onArrow) return [];
        const sourceName = resourceStore.getResource(sourceId)?.name ?? 'the source';
        const toProblem = (kind: ArrowProblemKind, items: string[], text: string, hint: string): ArrowProblem =>
            ({ kind, severity: SEVERITIES[kind], place: { sourceId, targetId }, text, items, hint });

        return worstFirst([
            toProblem('notCarried', getAffectedNames(onArrow.notCarried), 'Sent through an API that does not send it',
                `Add it to the API of ${sourceName}, or move it to another connection.`),
            toProblem('unknownWay', getAffectedNames(onArrow.unknownWay), 'Not known yet how this gets there',
                'Find out how the information is transferred, and set the kind of the connection.'),
            toProblem('nothingSent', [...new Set(onArrow.nothingSent.map(getConnectionName))], 'No known information goes through this connection',
                'Add what goes through it, or remove the connection when nothing does.')
        ].filter(problem => problem.items.length));
    }

    return { getEntryProblems, getItemProblems, getArrowProblems };
}
