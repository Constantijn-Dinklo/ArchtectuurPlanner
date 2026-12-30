import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { getSeverity, getWorstSeverity, useInformationProblemsService, worstFirst } from "./informationProblems.service";
import type { InformationSource } from "../types/informationField.type";
import type { InformationProblem, ProblemKind, ProblemSeverity } from "../types/informationProblem.types";
import { useFlowItemsService } from "./flowItems.service";
import { findDataSection, getDataSectionNames, getDisplay, getInternalFlows, getResourceIcon, getSendingDataSection, getTypeLabel, isOnlyFields, RESOURCE_TYPES, type DataSection, type DataSectionRef } from "../types/resource.type";

export type InformationKind = 'field' | 'object';

export interface ChainStep extends DataSectionRef {
    // Only when the information is there more than once
    entryId?: string;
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
    // Every place that has it
    holders: ChainStep[];
    problems: ChainProblem[];
    status: ChainStatus;
}

export function stepKey(step: ChainStep) {
    return `${step.resourceId}:${step.dataSection}${step.entryId ? `:${step.entryId}` : ''}`;
}

function toRouteProblem(kind: ProblemKind, text: string, stepKey?: string): ChainProblem {
    return { kind, severity: getSeverity(kind), text, stepKey };
}

export function useInformationChainService() {
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();
    const resourceStore = useResourceStore();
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

        const sourceStep = source ? getSourceStep(source, id) : undefined;
        const flowEdges = sourceStep ? toSourceFlow(edges, sourceStep) : edges;
        const flowKeys = new Set(flowEdges.flatMap(edge => [stepKey(edge.sourceStep), stepKey(edge.targetStep)]));
        const ownInputKeys = sourceStep ? getOwnInputKeys(sourceStep) : [];

        const looseSteps = new Map<string, ChainStep>();
        [...holders, ...(sourceStep ? [sourceStep] : [])]
            .filter(step => !flowKeys.has(stepKey(step)) && !ownInputKeys.includes(stepKey(step)))
            .forEach(step => looseSteps.set(stepKey(step), step));
        looseSteps.forEach((step, key) => steps.set(key, step));

        const unconnectedSteps = sourceStep ? getUnconnectedSteps(sourceStep, flowEdges, [...looseSteps.values()]) : [];
        const unconnectedEdges: ChainEdge[] = unconnectedSteps.map(targetStep => ({ sourceStep: sourceStep!, targetStep, carriedByObjectIds: [], unconnected: true }));

        const problems: ChainProblem[] = [
            ...knownProblems,
            ...sourceStep ? getNotConnectedProblems(kind, sourceStep, unconnectedSteps, knownProblems) : []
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

    function getSourceStep(source: InformationSource, informationId: string): ChainStep | undefined {
        const resource = resourceStore.getResource(source.resourceId);
        const dataSection = resource && getSendingDataSection(resource.type);
        if (!dataSection) return undefined;
        const entries = resourceStore.getEntries(resource, dataSection).filter(entry => entry.informationId === informationId);
        const entry = entries.find(candidate => !informationFlowStore.getFlowsIntoEntry(candidate.entryId).length) ?? entries[0];
        return toStep({ resourceId: resource.id, dataSection, entryId: entry?.entryId });
    }

    function getRepeatedEntryId(resourceId: string, dataSection: DataSection, entryId: string | undefined) {
        const entries = resourceStore.getEntries(resourceId, dataSection);
        const entry = entries.find(candidate => candidate.entryId === entryId);
        if (!entry) return undefined;
        return entries.filter(candidate => candidate.informationId === entry.informationId).length > 1 ? entryId : undefined;
    }

    function toStep({ resourceId, dataSection, entryId }: DataSectionRef & { entryId?: string }): ChainStep {
        const repeated = getRepeatedEntryId(resourceId, dataSection, entryId);
        return repeated ? { resourceId, dataSection, entryId: repeated } : { resourceId, dataSection };
    }

    function getOwnInputKeys({ resourceId, dataSection }: ChainStep) {
        const type = resourceStore.getResource(resourceId)?.type;
        if (!type) return [];
        return getInternalFlows(type).filter(({ to }) => to === dataSection).map(({ from }) => stepKey({ resourceId, dataSection: from }));
    }

    function toSourceFlow(edges: ChainEdge[], sourceStep: ChainStep): ChainEdge[] {
        const sourceKey = stepKey(sourceStep);
        const unfedKeys = getOwnInputKeys(sourceStep).filter(inputKey =>
            !edges.some(edge => stepKey(edge.targetStep) === inputKey) &&
            edges.every(edge => stepKey(edge.sourceStep) !== inputKey || stepKey(edge.targetStep) === sourceKey)
        );
        return edges.filter(edge => !unfedKeys.includes(stepKey(edge.sourceStep)));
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

    function getEdges(flows: InformationFlow[]): ChainEdge[] {
        return flows.map(flow => flowToEdge(flow, getCarryingFlow(flow)?.informationId));
    }

    function flowToEdge(flow: InformationFlow, carriedByObjectId?: string): ChainEdge {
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
        const objectIds = resourceStore.getEntries(step.resourceId, step.dataSection)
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

    function getHolders(kind: InformationKind, id: string): ChainStep[] {
        const holders: ChainStep[] = [];
        const objectFieldIds = kind === 'object' ? [...informationObjectStore.getContents([id]).fieldIds] : [];
        for (const resource of resourceStore.resources) {
            for (const { name: dataSection, onlyFields } of RESOURCE_TYPES[resource.type].dataSections) {
                const entries = resourceStore.getEntries(resource, dataSection).filter(entry => entry.informationId === id);
                holders.push(...entries.map(({ entryId }) => toStep({ resourceId: resource.id, dataSection, entryId })));
                if (!onlyFields || !objectFieldIds.length) continue;
                const { fieldIds } = resourceStore.getDataSection(resource, dataSection);
                if (objectFieldIds.every(fieldId => fieldIds.includes(fieldId))) {
                    holders.push({ resourceId: resource.id, dataSection });
                }
            }
        }

        return holders;
    }

    // A table that holds an object by its columns: only its fields go there, never the object itself
    function isHeldByColumns(kind: InformationKind, { resourceId, dataSection }: ChainStep) {
        const type = resourceStore.getResource(resourceId)?.type;
        return kind === 'object' && !!type && isOnlyFields(type, dataSection);
    }

    // ---- Problems ----

    function getHolderProblems(kind: InformationKind, id: string, holder: ChainStep): InformationProblem[] {
        const { resourceId, dataSection, entryId } = holder;
        const entries = resourceStore.getEntries(resourceId, dataSection);
        if (isHeldByColumns(kind, holder)) {
            const { fieldIds } = informationObjectStore.getContents([id]);
            return informationProblemsService.getProblemsOfParts(resourceId, dataSection, entries.filter(entry => fieldIds.has(entry.informationId)));
        }
        return entries.filter(entry => entry.informationId === id && (!entryId || entry.entryId === entryId))
            .flatMap(entry => informationProblemsService.getEntryProblems(resourceId, dataSection, entry));
    }

    // Everything but notConnected, which depends on these
    function getKnownProblems(
        kind: InformationKind,
        id: string,
        sourceRef: InformationSource | null,
        flows: InformationFlow[],
        holders: ChainStep[]
    ): ChainProblem[] {
        const problems: ChainProblem[] = [];
        const noun = kind === 'field' ? 'field' : 'object';
        const sourceId = sourceRef?.resourceId ?? null;

        const source = sourceId ? resourceStore.getResource(sourceId) : undefined;
        if (!source) {
            problems.push(toRouteProblem('noSource', `No source is set for this ${noun}`));
        }
        else if (!holders.some(holder =>
            (holder.resourceId === source.id || resourceStore.getParent(holder.resourceId)?.id === source.id) &&
            holder.dataSection !== 'uses'
        )) {
            problems.push(toRouteProblem('sourceNotHeld', `The source, ${source.name}, does not have this ${noun}`));
        }

        for (const holder of holders) {
            const place = getStepLabel(holder);
            const key = stepKey(holder);
            problems.push(...getHolderProblems(kind, id, holder).map(problem =>
                ({ kind: problem.kind, severity: problem.severity, text: `${place}: ${problem.text}`, stepKey: key })));
        }

        const missingAt = new Set<string>();
        for (const flow of flows) {
            const { resourceId, dataSection } = flow.sourceInformationSection;
            if (holders.some(holder => holder.resourceId === resourceId && holder.dataSection === dataSection)) continue;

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
        knownProblems: ChainProblem[]
    ): ChainProblem[] {
        const keysWithRouteError = new Set(knownProblems
            .filter(problem => problem.kind === 'notBrought' || problem.kind === 'sourceMissing')
            .map(problem => problem.stepKey));
        return unconnectedSteps
            .filter(step => !keysWithRouteError.has(stepKey(step)) && !isHeldByColumns(kind, step) && step.resourceId !== sourceStep.resourceId)
            .map(step => toRouteProblem('notConnected',
                `It is not known yet how this ${kind} gets from ${getStepLabel(sourceStep)} to ${getStepLabel(step)}`, stepKey(step)));
    }

    // ---- Showing steps ----

    function getStepLabel({ resourceId, dataSection }: ChainStep) {
        const resource = resourceStore.getResource(resourceId);
        if (!resource) return 'Unknown resource';
        const parent = getDisplay(resource) === 'row' ? resourceStore.getParent(resourceId) : undefined;
        const details = [
            parent && `${getTypeLabel(resource.type).toLowerCase()} in ${parent.name}`,
            getDataSectionNames(resource.type).length > 1 && findDataSection(resource.type, dataSection)?.label.toLowerCase()
        ].filter(Boolean);
        return details.length ? `${resource.name} (${details.join(', ')})` : resource.name;
    }

    function getStepIcon(step: ChainStep) {
        const resource = resourceStore.getResource(step.resourceId);
        return resource ? getResourceIcon(resource) : 'pi pi-box';
    }

    function getStepType(step: ChainStep) {
        return resourceStore.getResource(step.resourceId)?.type;
    }

    return { getChain, getStepLabel, getStepIcon, getStepType };
}
