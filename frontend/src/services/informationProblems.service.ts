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

const SEVERITIES: Record<ProblemKind, ProblemSeverity> = {
    notBrought: 'error',
    noSource: 'warning',
    notCarried: 'error',
    notUsed: 'warning',
    unknownKind: 'warning',
    nothingSent: 'warning',
    notAtOwner: 'error',
    notUsedInApi: 'warning',
    unusedApi: 'warning',
    sourceNotHeld: 'error',
    sourceMissing: 'error',
    notConnected: 'warning'
};

export function getSeverity(kind: ProblemKind): ProblemSeverity {
    return SEVERITIES[kind];
}

export function worstFirst<T extends { severity: ProblemSeverity }>(problems: T[]): T[] {
    return [...problems].sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
}

export function getWorstSeverity(problems: { severity: ProblemSeverity }[]): ProblemSeverity | undefined {
    return worstFirst(problems)[0]?.severity;
}

export function getProblemsText(problems: { text: string }[]): string | undefined {
    return [...new Set(problems.map(problem => problem.text))].join('\n') || undefined;
}

export function getProblemSummary(problems: { severity: ProblemSeverity, text: string }[]): ProblemSummary | undefined {
    const severity = getWorstSeverity(problems);
    const text = getProblemsText(problems);
    return severity && text ? { text, severity } : undefined;
}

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

    function getOwnProblems(resourceId: string, dataSection: DataSection, entry: Entry): InformationProblem[] {
        const toProblem = (kind: ProblemKind, text: string): InformationProblem =>
            ({ kind, severity: SEVERITIES[kind], place: { resourceId, dataSection, entryId: entry.entryId }, text });
        const problems: InformationProblem[] = [];
        const arrivingFlows = informationFlowStore.getFlowsIntoEntry(entry.entryId);
        const type = resourceStore.getResource(resourceId)?.type;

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

        for (const flow of arrivingFlows.filter(flow => !informationTransferService.isSentByApi(flow))) {
            const senderName = resourceStore.getResource(flow.sourceInformationSection.resourceId)?.name ?? 'another part';
            problems.push(toProblem('notCarried', `Sent from ${senderName} through an API that does not send it`));
        }

        const rule = type && getDataSectionRule(type, dataSection);
        if (rule?.sends && !rule.receives && outputUsageService.isUnusedEntry(resourceId, entry)) {
            problems.push(toProblem('notUsed', 'Not used by any other resource'));
        }

        return problems;
    }

    function getPartProblems<T extends { text: string }>({ kind, informationId }: Entry, problems: T[]): T[] {
        const name = resourceStore.getInformationName(kind, informationId);
        return problems.map(problem => ({ ...problem, text: `${name}: ${problem.text}` }));
    }

    function getEntryProblems(resourceId: string, dataSection: DataSection, entry: Entry): InformationProblem[] {
        const inObject = getProblemsOfParts(resourceId, dataSection, resourceStore.getChildEntries(entry.entryId));
        return worstFirst([...getOwnProblems(resourceId, dataSection, entry), ...inObject]);
    }

    function getProblemsOfParts(resourceId: string, dataSection: DataSection, parts: Entry[]): InformationProblem[] {
        return parts.flatMap(part => getPartProblems(part, getEntryProblems(resourceId, dataSection, part)));
    }

    function getItemProblems(resourceId: string, dataSection: DataSection, item: InformationItem): InformationProblem[] {
        const problems = item.entries.flatMap(entry => getEntryProblems(resourceId, dataSection, entry));
        // Those of the information itself before those of what is in it, also when they are of different entries
        const isOwn = (problem: InformationProblem) => item.entries.some(entry => entry.entryId === problem.place.entryId);
        return worstFirst([...problems.filter(isOwn), ...problems.filter(problem => !isOwn(problem))]);
    }

    // <-- Apis -->

    const connectedApiIds = computed(() => new Set(connectionStore.connections.flatMap(connection => connection.kind === 'api' ? [connection.apiId] : [])));

    // Worked out once per change instead of once per entry
    const usedEntryIdsPerApi = computed(() => new Map(apiStore.apis.map(api => [api.id, getUsedEntryIds(api, getFlowsThrough(api.id))])));

    function toApiProblem(kind: ApiProblem['kind'], apiId: string, text: string, entryId?: string): ApiProblem {
        return { kind, severity: SEVERITIES[kind], place: { apiId, entryId }, text };
    }

    function getApiEntryProblems(api: Api, entry: Entry): ApiProblem[] {
        const problems: ApiProblem[] = [];
        if (!isAtOwner(api, entry)) {
            const owner = resourceStore.getResource(api.ownerId);
            const section = owner && getSendingDataSection(owner.type);
            const label = section && findDataSection(owner.type, section)?.label.toLowerCase();
            problems.push(toApiProblem('notAtOwner', api.id,
                `${owner?.name ?? 'The resource'} no longer has this in its ${label ?? 'output'}, so nothing brings it to this API`, entry.entryId));
        }
        if (connectedApiIds.value.has(api.id) && !usedEntryIdsPerApi.value.get(api.id)?.has(entry.entryId)) {
            problems.push(toApiProblem('notUsedInApi', api.id, 'Nobody uses this through this API', entry.entryId));
        }
        const inObject = getEntriesIn(api, entry.entryId).flatMap(child => getPartProblems(child, getApiEntryProblems(api, child)));
        return worstFirst([...problems, ...inObject]);
    }

    function getUnusedApiProblem(api: Api): ApiProblem | undefined {
        return connectedApiIds.value.has(api.id) ? undefined : toApiProblem('unusedApi', api.id, 'No connection uses this API');
    }

    function getApiProblems(api: Api): ApiProblem[] {
        const unused = getUnusedApiProblem(api);
        const carried = getEntriesIn(api, null).flatMap(entry => getPartProblems(entry, getApiEntryProblems(api, entry)));
        return worstFirst([...unused ? [unused] : [], ...carried]);
    }

    // <-- Arrows on the canvas -->

    function getConnectionProblem(flow: InformationFlow): 'notCarried' | 'unknownKind' | undefined {
        if (!informationTransferService.isSentByApi(flow)) return 'notCarried';
        if (connectionStore.getConnection(flow.connectionId)?.kind === 'unknown') return 'unknownKind';
        return undefined;
    }

    interface OnArrow {
        notCarried: InformationFlow[];
        unknownKind: InformationFlow[];
        nothingSent: Connection[];
        notAtOwner: Set<Api>;
    }

    const toArrowKey = (sourceResourceId: string, targetResourceId: string) => `${sourceResourceId}>${targetResourceId}`;

    // Worked out once per change instead of once per arrow
    const problemsPerArrow = computed(() => {
        const arrows = new Map<string, OnArrow>();
        const getOnArrow = (sourceResourceId: string, targetResourceId: string) => {
            const key = toArrowKey(getVisibleEndId(sourceResourceId), getVisibleEndId(targetResourceId));
            const onArrow = arrows.get(key) ?? { notCarried: [], unknownKind: [], nothingSent: [], notAtOwner: new Set() };
            arrows.set(key, onArrow);
            return onArrow;
        };
        for (const flow of informationFlowStore.flows) {
            const kind = getConnectionProblem(flow);
            if (kind) getOnArrow(flow.sourceInformationSection.resourceId, flow.targetInformationSection.resourceId)[kind].push(flow);
        }
        const usedConnectionIds = new Set(informationFlowStore.flows.map(flow => flow.connectionId));
        for (const connection of connectionStore.connections) {
            if (!usedConnectionIds.has(connection.id)) getOnArrow(connection.sourceResource.id, connection.targetResource.id).nothingSent.push(connection);
            const api = connection.kind === 'api' && apiStore.getApi(connection.apiId);
            if (api && api.information.some(entry => !isAtOwner(api, entry))) {
                getConnectionPieces(connection).forEach(({ sourceResourceId, targetResourceId }) => getOnArrow(sourceResourceId, targetResourceId).notAtOwner.add(api));
            }
        }
        return arrows;
    });

    function getPathNames(paths: InformationPath[]) {
        const names = [...paths]
            .sort((a, b) => Number(b.at(-1)?.kind === 'object') - Number(a.at(-1)?.kind === 'object'))
            .map(path => path
                .map(({ kind, informationId }) => `${kind === 'object' ? '▱ ' : ''}${resourceStore.getInformationName(kind, informationId)}`)
                .join(': '));
        return [...new Set(names)];
    }

    function getAffectedNames(flows: InformationFlow[]) {
        const flowIds = new Set(flows.map(flow => flow.id));
        return getPathNames(flows.filter(flow => !flowIds.has(getCarryingFlow(flow)?.id ?? '')).map(getFlowPath));
    }

    function getNamesNotAtOwner(apis: Iterable<Api>) {
        return getPathNames([...apis].flatMap(api => {
            const missing = api.information.filter(entry => !isAtOwner(api, entry));
            const missingIds = new Set(missing.map(entry => entry.entryId));
            return missing.filter(entry => !missingIds.has(entry.parentEntryId ?? '')).map(entry => getPathOf(api, entry));
        }));
    }

    function getConnectionName(connection: Connection) {
        const apiOrDescription = connection.kind === 'api' ? apiStore.getApi(connection.apiId)?.url : connection.description;
        return [getConnectionKindInfo(connection.kind).label, apiOrDescription].filter(Boolean).join(' · ');
    }

    function getArrowProblems(sourceResourceId: string, targetResourceId: string): ArrowProblem[] {
        const onArrow = problemsPerArrow.value.get(toArrowKey(sourceResourceId, targetResourceId));
        if (!onArrow) return [];
        const sourceName = resourceStore.getResource(sourceResourceId)?.name ?? 'the source';
        const toProblem = (kind: ArrowProblemKind, items: string[], text: string, hint: string): ArrowProblem =>
            ({ kind, severity: SEVERITIES[kind], place: { sourceResourceId, targetResourceId }, text, items, hint });

        return worstFirst([
            toProblem('notCarried', getAffectedNames(onArrow.notCarried), 'Sent through an API that does not send it',
                `Add it to the API of ${sourceName}, or move it to another connection.`),
            toProblem('notAtOwner', getNamesNotAtOwner(onArrow.notAtOwner), `The API sends this, but ${sourceName} no longer has it`,
                `Add it to ${sourceName} again, or remove it from the API.`),
            toProblem('unknownKind', getAffectedNames(onArrow.unknownKind), 'Not known yet how this gets there',
                'Find out how the information is transferred, and set the kind of the connection.'),
            toProblem('nothingSent', [...new Set(onArrow.nothingSent.map(getConnectionName))], 'No known information goes through this connection',
                'Add what goes through it, or remove the connection when nothing does.')
        ].filter(problem => problem.items.length));
    }

    return { getEntryProblems, getProblemsOfParts, getItemProblems, getApiEntryProblems, getApiProblems, getUnusedApiProblem, getArrowProblems };
}
