import { computed } from "vue";
import { useApiStore, type Api } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { getConnectionKindInfo, type Connection } from "../types/connection.types";
import type { ProblemSummary } from "../types/informationTree.types";
import type { ApiProblem, ArrowProblem, ArrowProblemKind, InformationProblem, ProblemKind, ProblemSeverity } from "../types/informationProblem.types";
import { canArriveIn, findDataSection, getDataSectionRule, getSendingDataSection, type DataSection, type Entry, type InformationItem, type InformationPath } from "../types/resource.type";
import { useCarriedInformationService } from "./carriedInformation.service";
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
    nothingSent: 'warning',
    notAtOwner: 'error',
    notUsedInApi: 'warning',
    unusedApi: 'warning',
    sourceNotHeld: 'error',
    sourceMissing: 'error',
    notConnected: 'warning'
};

// For the problems of a whole route, which the information chain finds itself, and for a view that shows one kind of
// problem in a place of its own
export function getSeverity(kind: ProblemKind): ProblemSeverity {
    return SEVERITIES[kind];
}

// Errors before warnings; problems that are equally severe keep their order
export function worstFirst<T extends { severity: ProblemSeverity }>(problems: T[]): T[] {
    return [...problems].sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
}

// The colour of a place or an arrow, and whether a chain is broken: an error is never hidden behind a warning
export function getWorstSeverity(problems: { severity: ProblemSeverity }[]): ProblemSeverity | undefined {
    return worstFirst(problems)[0]?.severity;
}

// All of them, one per line; undefined when there are none
export function getProblemsText(problems: { text: string }[]): string | undefined {
    return [...new Set(problems.map(problem => problem.text))].join('\n') || undefined;
}

// What a row in the details shows: every problem, in the colour of the worst
export function getProblemSummary(problems: { severity: ProblemSeverity, text: string }[]): ProblemSummary | undefined {
    const severity = getWorstSeverity(problems);
    const text = getProblemsText(problems);
    return severity && text ? { text, severity } : undefined;
}

// What is wrong with information, with the arrows it goes over and with the apis that carry it. The details, the canvas
// and the information chain all ask here, so they never disagree
export function useInformationProblemsService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const { getConnectionPieces, getVisibleEndId } = useCanvasEndService();
    const { getCarryingFlow, getFlowPath } = useFlowItemsService();
    const { getEntriesIn, getFlowsThrough, getPathOf, getUsedEntryIds, isAtOwner } = useCarriedInformationService();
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

    // The problems of a part, for what it is in: with the name of the part
    function getPartProblems<T extends { text: string }>({ kind, informationId }: Entry, problems: T[]): T[] {
        const name = resourceStore.getInformationName(kind, informationId);
        return problems.map(problem => ({ ...problem, text: `${name}: ${problem.text}` }));
    }

    // Its own problems and those of everything in it here, at any depth, so they are seen without opening the object
    function getEntryProblems(resourceId: string, dataSection: DataSection, entry: Entry): InformationProblem[] {
        const inObject = getProblemsOfParts(resourceId, dataSection, resourceStore.getChildEntries(entry.entryId));
        return worstFirst([...getOwnProblems(resourceId, dataSection, entry), ...inObject]);
    }

    // The problems of these entries as parts of an object: those in its entry, or the columns that make a table hold it
    function getProblemsOfParts(resourceId: string, dataSection: DataSection, parts: Entry[]): InformationProblem[] {
        return parts.flatMap(part => getPartProblems(part, getEntryProblems(resourceId, dataSection, part)));
    }

    // For the canvas, where information that is in the data section more than once is one item
    function getItemProblems(resourceId: string, dataSection: DataSection, item: InformationItem): InformationProblem[] {
        const problems = item.entries.flatMap(entry => getEntryProblems(resourceId, dataSection, entry));
        // Those of the information itself before those of what is in it, also when they are of different entries
        const isOwn = (problem: InformationProblem) => item.entries.some(entry => entry.entryId === problem.place.entryId);
        return worstFirst([...problems.filter(isOwn), ...problems.filter(problem => !isOwn(problem))]);
    }

    // <-- Apis -->

    const connectedApiIds = computed(() => new Set(connectionStore.connections.flatMap(connection => connection.kind === 'api' ? [connection.apiId] : [])));

    // The entries that something goes through each api for, over all its connections, worked out once per change
    // instead of once per entry
    const usedEntryIdsPerApi = computed(() => new Map(apiStore.apis.map(api => [api.id, getUsedEntryIds(api, getFlowsThrough(api.id))])));

    function toApiProblem(kind: ApiProblem['kind'], apiId: string, text: string, entryId?: string): ApiProblem {
        return { kind, severity: SEVERITIES[kind], place: { apiId, entryId }, text };
    }

    // What is wrong with something an api carries, and with everything in it there. The same for every connection of the
    // api: that one receiver does not use it is no problem when another one does
    function getApiEntryProblems(api: Api, entry: Entry): ApiProblem[] {
        const problems: ApiProblem[] = [];
        if (!isAtOwner(api, entry)) {
            const owner = resourceStore.getResource(api.ownerId);
            const section = owner && getSendingDataSection(owner.type);
            const label = section && findDataSection(owner.type, section)?.label.toLowerCase();
            problems.push(toApiProblem('notAtOwner', api.id,
                `${owner?.name ?? 'The resource'} no longer has this in its ${label ?? 'output'}, so nothing brings it to this API`, entry.entryId));
        }
        // When nothing uses the api at all, that is one problem of the api
        if (connectedApiIds.value.has(api.id) && !usedEntryIdsPerApi.value.get(api.id)?.has(entry.entryId)) {
            problems.push(toApiProblem('notUsedInApi', api.id, 'Nobody uses this through this API', entry.entryId));
        }
        const inObject = getEntriesIn(api, entry.entryId).flatMap(child => getPartProblems(child, getApiEntryProblems(api, child)));
        return worstFirst([...problems, ...inObject]);
    }

    // The one problem of an api that no connection uses
    function getUnusedApiProblem(api: Api): ApiProblem | undefined {
        return connectedApiIds.value.has(api.id) ? undefined : toApiProblem('unusedApi', api.id, 'No connection uses this API');
    }

    // What is wrong with an api, and with everything it carries
    function getApiProblems(api: Api): ApiProblem[] {
        const unused = getUnusedApiProblem(api);
        const carried = getEntriesIn(api, null).flatMap(entry => getPartProblems(entry, getApiEntryProblems(api, entry)));
        return worstFirst([...unused ? [unused] : [], ...carried]);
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
        // The apis on it that carry something their owner no longer has
        notAtOwner: Set<Api>;
    }

    const toArrowKey = (sourceId: string, targetId: string) => `${sourceId}>${targetId}`;

    // The flows, connections and apis with a problem per arrow, worked out once per change instead of once per arrow. Each is
    // on the arrow between the visible ends of its own ends, by the same rule as the arrow itself (a script at its application while
    // scripts are hidden, a file at its file location while files are hidden)
    const problemsPerArrow = computed(() => {
        const arrows = new Map<string, OnArrow>();
        const getOnArrow = (sourceId: string, targetId: string) => {
            const key = toArrowKey(getVisibleEndId(sourceId), getVisibleEndId(targetId));
            const onArrow = arrows.get(key) ?? { notCarried: [], unknownWay: [], nothingSent: [], notAtOwner: new Set() };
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
            const api = connection.kind === 'api' && apiStore.getApi(connection.apiId);
            if (api && api.information.some(entry => !isAtOwner(api, entry))) {
                getConnectionPieces(connection).forEach(({ sourceId, targetId }) => getOnArrow(sourceId, targetId).notAtOwner.add(api));
            }
        }
        return arrows;
    });

    // The name of the information at the end of each path with the way to it, objects first
    function getPathNames(paths: InformationPath[]) {
        const names = [...paths]
            .sort((a, b) => Number(b.at(-1)?.kind === 'object') - Number(a.at(-1)?.kind === 'object'))
            .map(path => path
                .map(({ kind, informationId }) => `${kind === 'object' ? '▱ ' : ''}${resourceStore.getInformationName(kind, informationId)}`)
                .join(': '));
        return [...new Set(names)];
    }

    // The names of the information of these flows. What goes along in an object that is named as well is left out; a
    // part that has the problem while its object does not is named with the way to it
    function getAffectedNames(flows: InformationFlow[]) {
        const flowIds = new Set(flows.map(flow => flow.id));
        return getPathNames(flows.filter(flow => !flowIds.has(getCarryingFlow(flow)?.id ?? '')).map(getFlowPath));
    }

    // The names of what these apis carry that the owner no longer has, in the same way
    function getNamesNotAtOwner(apis: Iterable<Api>) {
        return getPathNames([...apis].flatMap(api => {
            const missing = api.information.filter(entry => !isAtOwner(api, entry));
            const missingIds = new Set(missing.map(entry => entry.entryId));
            return missing.filter(entry => !missingIds.has(entry.parentEntryId ?? '')).map(entry => getPathOf(api, entry));
        }));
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
            toProblem('notAtOwner', getNamesNotAtOwner(onArrow.notAtOwner), `The API sends this, but ${sourceName} no longer has it`,
                `Add it to ${sourceName} again, or remove it from the API.`),
            toProblem('unknownWay', getAffectedNames(onArrow.unknownWay), 'Not known yet how this gets there',
                'Find out how the information is transferred, and set the kind of the connection.'),
            toProblem('nothingSent', [...new Set(onArrow.nothingSent.map(getConnectionName))], 'No known information goes through this connection',
                'Add what goes through it, or remove the connection when nothing does.')
        ].filter(problem => problem.items.length));
    }

    return { getEntryProblems, getProblemsOfParts, getItemProblems, getApiEntryProblems, getApiProblems, getUnusedApiProblem, getArrowProblems };
}
