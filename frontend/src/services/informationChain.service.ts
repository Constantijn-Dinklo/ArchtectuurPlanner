import { usePartService } from "./part.service";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFlowStore, type FlowEnd, type InformationFlow } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { getSeverity, getWorstSeverity, useInformationProblemsService, worstFirst } from "./informationProblems.service";
import type { InformationSource } from "../types/informationField.type";
import type { InformationProblem, ProblemKind, ProblemSeverity } from "../types/informationProblem.types";
import { useFlowItemsService } from "./flowItems.service";
import { canArriveIn, findDataSection, getDataSectionNames, getDisplay, getResourceIcon, getTypeLabel, RESOURCE_TYPES, type DataRole, type DataSection, type ResourceType } from "../types/resource.type";

const HOLDER_ROLES: Record<DataRole, HolderRole> = {
    input: 'input',
    output: 'output',
    contains: 'contains',
    provides: 'provided',
    receives: 'received',
    uses: 'endpoint'
};

export type InformationKind = 'field' | 'object';

export interface ChainStep {
    resourceId: string;
    side?: 'input' | 'output';
    // Only when the information is there more than once
    entryId?: string;
    // The script, file or endpoint inside the resource, when the step is one
    componentId?: string;
}

export interface ChainEdge {
    sourceStep: ChainStep;
    targetStep: ChainStep;
    // Empty when the information travels on its own
    carriedByObjectIds: string[];
    // The source has to reach the target, but it is not known how
    unconnected?: boolean;
    apiIds?: string[];
}

export interface ChainStepView extends ChainStep {
    objectNames: string[];
    problems: ChainProblem[];
    isSource: boolean;
}

export interface ChainLinkView {
    // The objects it travels in
    objectNames: string[];
    // Not known yet how it gets to the next step
    unconnected: boolean;
    apiUrls: string[];
}

export interface Chain {
    steps: ChainStepView[];
    // links[i] connects steps[i] to steps[i + 1]
    links: ChainLinkView[];
}

// The chains merged: what they share from the start is one step, that splits where they go apart
export interface ChainBranch {
    step: ChainStepView;
    // From the previous step; undefined at the start
    link?: ChainLinkView;
    children: ChainBranch[];
}

export type HolderRole = 'input' | 'output' | 'column' | 'provided' | 'received' | 'contains' | 'endpoint';

export interface ChainHolder {
    resourceId: string;
    componentId?: string;
    role: HolderRole;
    dataSection: DataSection;
    // Only when the information is there more than once
    entryId?: string;
}

export interface ChainProblem {
    kind: ProblemKind;
    severity: ProblemSeverity;
    text: string;
    // Undefined when it is about the information as a whole
    stepKey?: string;
}

// noSource and warning have no error. noSource: only when the information itself has no source
export type ChainStatus = 'complete' | 'noSource' | 'warning' | 'broken';

export interface InformationChain {
    kind: InformationKind;
    id: string;
    name: string;
    steps: ChainStep[];
    edges: ChainEdge[];
    chains: Chain[];
    branches: ChainBranch[];
    // The objects that have it in their definition
    containingObjectNames: string[];
    holders: ChainHolder[];
    problems: ChainProblem[];
    status: ChainStatus;
}

export function stepKey(step: ChainStep) {
    if (step.componentId) return `component:${step.componentId}`;
    return `${step.resourceId}:${step.side ?? ''}${step.entryId ? `:${step.entryId}` : ''}`;
}

function toRouteProblem(kind: ProblemKind, text: string, stepKey?: string): ChainProblem {
    return { kind, severity: getSeverity(kind), text, stepKey };
}

export function useInformationChainService() {
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();
    const resourceStore = useResourceStore();
    const partService = usePartService();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const informationProblemsService = useInformationProblemsService();
    const { getCarryingFlow } = useFlowItemsService();

    function getChain(kind: InformationKind, id: string): InformationChain | undefined {
        if (kind === 'field') {
            const field = informationFieldStore.getInformationField(id);
            if (!field) return undefined;
            return assemble(kind, id, field.fieldName, field.source);
        }

        const object = informationObjectStore.getInformationObject(id);
        if (!object) return undefined;
        return assemble(kind, id, object.objectName, object.source);
    }

    function assemble(kind: InformationKind, id: string, name: string, source: InformationSource | null): InformationChain {
        const holders = getHolders(kind, id);
        const flows = informationFlowStore.getInformationFlows(id);
        const edges = getEdges(flows);
        const knownProblems = getKnownProblems(kind, id, source, flows, holders);

        const steps = new Map<string, ChainStep>();
        edges.forEach(edge => {
            steps.set(stepKey(edge.sourceStep), edge.sourceStep);
            steps.set(stepKey(edge.targetStep), edge.targetStep);
        });

        const holderSteps = holders.map(holderToStep);
        const sourceStep = source && resourceStore.getResource(source.resourceId) ? getSourceStep(source, id) : undefined;
        const flowEdges = sourceStep ? toSourceFlow(edges, sourceStep) : edges;
        const flowKeys = new Set(flowEdges.flatMap(edge => [stepKey(edge.sourceStep), stepKey(edge.targetStep)]));
        const ownInputKey = sourceStep?.side === 'output' ? stepKey({ resourceId: sourceStep.resourceId, side: 'input' }) : undefined;

        const looseSteps = new Map<string, ChainStep>();
        [...holderSteps, ...(sourceStep ? [sourceStep] : [])]
            .filter(step => !flowKeys.has(stepKey(step)) && stepKey(step) !== ownInputKey)
            .forEach(step => looseSteps.set(stepKey(step), step));
        looseSteps.forEach((step, key) => steps.set(key, step));

        const unconnectedSteps = sourceStep ? getUnconnectedSteps(sourceStep, flowEdges, [...looseSteps.values()]) : [];
        const unconnectedEdges: ChainEdge[] = unconnectedSteps.map(targetStep => ({ sourceStep: sourceStep!, targetStep, carriedByObjectIds: [], unconnected: true }));

        const problems: ChainProblem[] = [
            ...knownProblems,
            ...sourceStep ? getNotConnectedProblems(kind, sourceStep, unconnectedSteps, holders, knownProblems) : []
        ];

        const chains = buildChains(
            [...flowEdges, ...unconnectedEdges],
            [...looseSteps.values()],
            step => getStepObjectIds(step, id),
            key => worstFirst(problems.filter(problem => problem.stepKey === key)),
            sourceStep && stepKey(sourceStep)
        );

        let status: ChainStatus = 'complete';
        if (getWorstSeverity(problems) === 'error') status = 'broken';
        // Of the information itself: that a part of an object has no source is a warning like any other
        else if (problems.some(problem => problem.kind === 'noSource' && !problem.stepKey)) status = 'noSource';
        else if (problems.length) status = 'warning';

        return { kind, id, name, steps: [...steps.values()], edges, chains, branches: mergeChains(chains), containingObjectNames: informationObjectStore.getContainingObjects(id).map(object => object.objectName), holders, problems, status };
    }

    // ---- The source ----

    function getSourceStep(source: InformationSource, informationId: string): ChainStep {
        if (resourceStore.getResource(source.resourceId)?.type !== 'application') return getPartStep(source.resourceId);
        const entries = resourceStore.getEntries(source.resourceId, 'output').filter(entry => entry.informationId === informationId);
        const entry = entries.find(candidate => !informationFlowStore.getFlowsIntoEntry(candidate.entryId).length) ?? entries[0];
        return toSideStep(source.resourceId, 'output', entry?.entryId);
    }

    function getRepeatedEntryId(resourceId: string, dataSection: DataSection, entryId: string | undefined) {
        const entries = resourceStore.getEntries(resourceId, dataSection);
        const entry = entries.find(candidate => candidate.entryId === entryId);
        if (!entry) return undefined;
        return entries.filter(candidate => candidate.informationId === entry.informationId).length > 1 ? entryId : undefined;
    }

    function toSideStep(resourceId: string, side: 'input' | 'output', entryId: string | undefined): ChainStep {
        const repeated = getRepeatedEntryId(resourceId, side, entryId);
        return repeated ? { resourceId, side, entryId: repeated } : { resourceId, side };
    }

    function toSourceFlow(edges: ChainEdge[], sourceStep: ChainStep): ChainEdge[] {
        const flow = edges.filter(edge => stepKey(edge.sourceStep) !== stepKey(edge.targetStep));
        if (sourceStep.side !== 'output') return flow;

        const sourceKey = stepKey(sourceStep);
        const inputKey = stepKey({ resourceId: sourceStep.resourceId, side: 'input' });
        const isOwnInput = !flow.some(edge => stepKey(edge.targetStep) === inputKey) &&
            flow.every(edge => stepKey(edge.sourceStep) !== inputKey || stepKey(edge.targetStep) === sourceKey);
        return isOwnInput ? flow.filter(edge => stepKey(edge.sourceStep) !== inputKey) : flow;
    }

    // Steps that only a loop leads to have no first step, so the first of them that is left is used
    function getUnconnectedSteps(sourceStep: ChainStep, edges: ChainEdge[], looseSteps: ChainStep[]): ChainStep[] {
        const steps = new Map<string, ChainStep>(looseSteps.map(step => [stepKey(step), step]));
        const next = new Map<string, string[]>();
        const hasIncoming = new Set<string>();
        for (const edge of edges) {
            steps.set(stepKey(edge.sourceStep), edge.sourceStep);
            steps.set(stepKey(edge.targetStep), edge.targetStep);
            hasIncoming.add(stepKey(edge.targetStep));
            next.set(stepKey(edge.sourceStep), [...(next.get(stepKey(edge.sourceStep)) ?? []), stepKey(edge.targetStep)]);
        }

        const reached = new Set<string>();
        function reach(key: string) {
            if (reached.has(key)) return;
            reached.add(key);
            next.get(key)?.forEach(reach);
        }
        reach(stepKey(sourceStep));

        const unconnected: ChainStep[] = [];
        function connect(key: string) {
            if (reached.has(key)) return;
            unconnected.push(steps.get(key)!);
            reach(key);
        }
        [...steps.keys()].filter(key => !hasIncoming.has(key)).forEach(connect);
        [...steps.keys()].forEach(connect);

        return unconnected;
    }

    // ---- Edges ----

    function withoutLoops(edges: ChainEdge[]) {
        return edges.filter(edge => stepKey(edge.sourceStep) !== stepKey(edge.targetStep));
    }

    function getEdges(flows: InformationFlow[]): ChainEdge[] {
        return withoutLoops(flows.map(flow => flowToEdge(flow, getCarryingFlow(flow)?.informationId)));
    }

    function getPartStep(partId: string): ChainStep {
        const resource = resourceStore.getResource(partId);
        if (!resource?.parentId || getDisplay(resource) !== 'row') return { resourceId: partId };
        return { resourceId: resource.parentId, componentId: partId };
    }

    function getPartId(place: { resourceId: string, componentId?: string }) {
        return place.componentId ?? place.resourceId;
    }

    function flowToEdge(flow: InformationFlow, carriedByObjectId?: string): ChainEdge {
        const toStep = (end: FlowEnd) => resourceStore.getResource(end.resourceId)?.type === 'application'
            ? toSideStep(end.resourceId, end.dataSection as 'input' | 'output', end.entryId)
            : getPartStep(end.resourceId);
        const sourceStep = toStep(flow.sourceInformationSection);
        const targetStep = toStep(flow.targetInformationSection);

        const connection = connectionStore.getConnection(flow.connectionId);
        return {
            sourceStep,
            targetStep,
            carriedByObjectIds: carriedByObjectId ? [carriedByObjectId] : [],
            apiIds: connection?.kind === 'api' ? [connection.apiId] : []
        };
    }

    function getStepObjectIds(step: ChainStep, id: string): string[] {
        const resource = resourceStore.getResource(getPartId(step));
        if (!resource) return [];
        const objectIds = (step.side ? [step.side] : getDataSectionNames(resource.type))
            .flatMap(dataSection => resourceStore.getEntries(resource, dataSection))
            .filter(entry => entry.informationId === id && (!step.entryId || entry.entryId === step.entryId))
            .map(entry => resourceStore.getEntry(entry.parentEntryId)?.informationId)
            .filter(objectId => objectId !== undefined);
        return [...new Set(objectIds)];
    }

    function getObjectNames(objectIds: string[]) {
        return objectIds.map(objectId => informationObjectStore.getInformationObject(objectId)?.objectName ?? 'Unknown object');
    }

    function buildChains(
        edges: ChainEdge[],
        looseSteps: ChainStep[],
        getStepObjectIdsOf: (step: ChainStep) => string[],
        getStepProblems: (key: string) => ChainProblem[],
        sourceKey?: string
    ): Chain[] {
        const steps = new Map<string, ChainStep>(looseSteps.map(step => [stepKey(step), step]));
        const next = new Map<string, string[]>();
        const hasIncoming = new Set<string>();
        const linkObjectIds = new Map<string, Set<string>>();
        const unconnectedLinks = new Set<string>();
        const linkApiIds = new Map<string, Set<string>>();

        for (const edge of edges) {
            const sourceKey = stepKey(edge.sourceStep);
            const targetKey = stepKey(edge.targetStep);

            steps.set(sourceKey, edge.sourceStep);
            steps.set(targetKey, edge.targetStep);
            hasIncoming.add(targetKey);

            const targets = next.get(sourceKey) ?? [];
            if (!targets.includes(targetKey)) targets.push(targetKey);
            next.set(sourceKey, targets);

            const linkKey = `${sourceKey}|${targetKey}`;
            const objectIds = linkObjectIds.get(linkKey) ?? new Set<string>();
            edge.carriedByObjectIds.forEach(objectId => objectIds.add(objectId));
            linkObjectIds.set(linkKey, objectIds);
            if (edge.unconnected) unconnectedLinks.add(linkKey);
            const apiIds = linkApiIds.get(linkKey) ?? new Set<string>();
            edge.apiIds?.forEach(apiId => apiIds.add(apiId));
            linkApiIds.set(linkKey, apiIds);
        }

        const chains: Chain[] = [];
        const visited = new Set<string>();

        function toChain(path: string[]): Chain {
            return {
                steps: path.map(key => {
                    const step = steps.get(key)!;
                    return {
                        ...step,
                        objectNames: getObjectNames(getStepObjectIdsOf(step)),
                        problems: getStepProblems(key),
                        isSource: key === sourceKey
                    };
                }),
                links: path.slice(1).map((key, index) => ({
                    objectNames: getObjectNames([...(linkObjectIds.get(`${path[index]}|${key}`) ?? [])]),
                    unconnected: unconnectedLinks.has(`${path[index]}|${key}`),
                    apiUrls: [...(linkApiIds.get(`${path[index]}|${key}`) ?? [])].map(apiId => apiStore.getApi(apiId)?.url ?? 'Unknown API')
                }))
            };
        }

        function walk(key: string, path: string[]) {
            visited.add(key);
            const currentPath = [...path, key];
            // Stop at steps that are already in the path, so a loop does not go on forever
            const targets = (next.get(key) ?? []).filter(targetKey => !currentPath.includes(targetKey));

            if (targets.length === 0) {
                chains.push(toChain(currentPath));
                return;
            }
            for (const targetKey of targets) {
                walk(targetKey, currentPath);
            }
        }

        if (sourceKey) {
            walk(sourceKey, []);
        }
        else {
            for (const key of steps.keys()) {
                if (!hasIncoming.has(key)) walk(key, []);
            }
        }
        // Whatever is left over is part of a loop without a start
        for (const key of steps.keys()) {
            if (!visited.has(key)) walk(key, []);
        }

        return chains;
    }

    function mergeChains(chains: Chain[]): ChainBranch[] {
        const starts: ChainBranch[] = [];

        for (const chain of chains) {
            let siblings = starts;
            chain.steps.forEach((step, index) => {
                let branch = siblings.find(sibling => stepKey(sibling.step) === stepKey(step));
                if (!branch) {
                    branch = { step, link: chain.links[index - 1], children: [] };
                    siblings.push(branch);
                }
                siblings = branch.children;
            });
        }

        return starts;
    }

    // ---- Holders ----

    function holderToStep(holder: ChainHolder): ChainStep {
        if (holder.componentId) return { resourceId: holder.resourceId, componentId: holder.componentId };
        if (holder.role === 'input' || holder.role === 'output') return toSideStep(holder.resourceId, holder.role, holder.entryId);
        return { resourceId: holder.resourceId };
    }

    function toHolders(place: Omit<ChainHolder, 'entryId'>, partId: string, id: string): ChainHolder[] {
        const entries = resourceStore.getEntries(partId, place.dataSection).filter(entry => entry.informationId === id);
        return entries.map(({ entryId }) => entries.length > 1 ? { ...place, entryId } : { ...place });
    }

    function getHolders(kind: InformationKind, id: string): ChainHolder[] {
        const holders: ChainHolder[] = [];
        const objectFieldIds = kind === 'object' ? [...informationObjectStore.getContents([id]).fieldIds] : [];
        for (const resource of resourceStore.resources) {
            const rule = RESOURCE_TYPES[resource.type];
            const place = resource.parentId && getDisplay(resource) === 'row'
                ? { resourceId: resource.parentId, componentId: resource.id }
                : { resourceId: resource.id };
            for (const dataSection of rule.dataSections) {
                const role = dataSection.onlyFields ? 'column' : HOLDER_ROLES[dataSection.role];
                holders.push(...toHolders({ ...place, role, dataSection: dataSection.name }, resource.id, id));
                if (!dataSection.onlyFields || !objectFieldIds.length) continue;
                const { fieldIds } = resourceStore.getDataSection(resource, dataSection.name);
                if (objectFieldIds.every(fieldId => fieldIds.includes(fieldId))) {
                    holders.push({ ...place, role, dataSection: dataSection.name });
                }
            }
        }

        return holders;
    }

    function partProvides(holders: ChainHolder[], partId: string) {
        return holders.some(holder =>
            (holder.componentId === partId || holder.resourceId === partId || partService.getContainerId(holder.resourceId) === partId) &&
            holder.role !== 'input' && holder.role !== 'endpoint'
        );
    }

    // ---- Problems ----

    function getHolderProblems(kind: InformationKind, id: string, holder: ChainHolder): InformationProblem[] {
        const partId = getPartId(holder);
        const { dataSection, entryId } = holder;
        const entries = resourceStore.getEntries(partId, dataSection);
        if (kind === 'object' && holder.role === 'column') {
            const { fieldIds } = informationObjectStore.getContents([id]);
            return informationProblemsService.getProblemsOfParts(partId, dataSection, entries.filter(entry => fieldIds.has(entry.informationId)));
        }
        return entries.filter(entry => entry.informationId === id && (!entryId || entry.entryId === entryId))
            .flatMap(entry => informationProblemsService.getEntryProblems(partId, dataSection, entry));
    }

    // Everything but notConnected, which depends on these
    function getKnownProblems(
        kind: InformationKind,
        id: string,
        sourceRef: InformationSource | null,
        flows: InformationFlow[],
        holders: ChainHolder[]
    ): ChainProblem[] {
        const problems: ChainProblem[] = [];
        const noun = kind === 'field' ? 'field' : 'object';
        const sourceId = sourceRef?.resourceId ?? null;

        const source = sourceId ? resourceStore.getResource(sourceId) : undefined;
        if (!source) {
            problems.push(toRouteProblem('noSource', `No source is set for this ${noun}`));
        }
        else if (!holders.some(holder =>
            (getPartId(holder) === source.id || holder.resourceId === source.id || partService.getContainerId(holder.resourceId) === source.id) &&
            holder.role !== 'endpoint'
        )) {
            problems.push(toRouteProblem('sourceNotHeld', `The source, ${source.name}, does not have this ${noun}`));
        }

        for (const holder of holders) {
            const place = getPlaceLabel(holder);
            const key = stepKey(holderToStep(holder));
            problems.push(...getHolderProblems(kind, id, holder).map(problem =>
                ({ kind: problem.kind, severity: problem.severity, text: `${place}: ${problem.text}`, stepKey: key })));
        }

        const missingAt = new Set<string>();
        for (const flow of flows) {
            const isForwarded = flow.sourceInformationSection.resourceId === flow.targetInformationSection.resourceId;
            const has = isForwarded
                ? holders.some(holder => getPartId(holder) === flow.sourceInformationSection.resourceId && holder.role === 'input')
                : partProvides(holders, flow.sourceInformationSection.resourceId);
            if (has) continue;

            const step = flowToEdge(flow).sourceStep;
            const key = stepKey(step);
            if (missingAt.has(key)) continue;
            missingAt.add(key);
            problems.push(toRouteProblem('sourceMissing', `${getStepLabel(step)} sends this ${noun} on, but no longer has it`, key));
        }

        return problems;
    }

    function getNotConnectedProblems(
        kind: InformationKind,
        sourceStep: ChainStep,
        unconnectedSteps: ChainStep[],
        holders: ChainHolder[],
        knownProblems: ChainProblem[]
    ): ChainProblem[] {
        const cannotReceive = holders.filter(holder => {
            const type = resourceStore.getResource(getPartId(holder))?.type;
            return type && !canArriveIn(type, holder.dataSection);
        });
        const places = new Map([
            ...unconnectedSteps.map(step => ({ step, label: getStepLabel(step) })),
            ...cannotReceive.map(holder => ({ step: holderToStep(holder), label: getPlaceLabel(holder) }))
        ].map(place => [stepKey(place.step), place]));

        const keysWithRouteError = new Set(knownProblems
            .filter(problem => problem.kind === 'notBrought' || problem.kind === 'sourceMissing')
            .map(problem => problem.stepKey));
        // An object never goes to a table itself, only its fields do: the problems of the columns say whether they get there
        const heldByColumns = new Set(kind === 'object'
            ? holders.filter(holder => holder.role === 'column').map(holder => stepKey(holderToStep(holder)))
            : []);

        return [...places]
            .filter(([key, { step }]) => !keysWithRouteError.has(key) && !heldByColumns.has(key)
                && getPartId(step) !== getPartId(sourceStep))
            .map(([key, { label }]) => toRouteProblem('notConnected',
                `It is not known yet how this ${kind} gets from ${getStepLabel(sourceStep)} to ${label}`, key));
    }

    // ---- Showing steps ----

    function getStepLabel(step: ChainStep) {
        const name = resourceStore.getResource(step.resourceId)?.name ?? 'Unknown resource';
        if (step.componentId) {
            const component = resourceStore.getResource(step.componentId);
            if (!component) return `Unknown part of ${name}`;
            return `${component.name} (${getTypeLabel(component.type).toLowerCase()} in ${name})`;
        }
        return step.side ? `${name} (${step.side})` : name;
    }

    function getPlaceLabel(holder: ChainHolder) {
        const step = holderToStep(holder);
        const type = resourceStore.getResource(getPartId(holder))?.type;
        const section = type && findDataSection(type, holder.dataSection);
        if (step.side || !section || getDataSectionNames(type).length < 2) return getStepLabel(step);
        return `${getStepLabel(step)}, ${section.label.toLowerCase()}`;
    }

    function getStepIcon(step: ChainStep) {
        const component = resourceStore.getResource(step.componentId);
        if (component) return getResourceIcon(component);
        const resource = resourceStore.getResource(step.resourceId);
        return resource ? getResourceIcon(resource) : 'pi pi-box';
    }

    function getStepComponentType(step: ChainStep): ResourceType | undefined {
        return resourceStore.getResource(step.componentId)?.type;
    }

    return { getChain, getStepLabel, getStepIcon, getStepComponentType };
}
