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

// The role a holder has for each data section of a resource. A resource that only holds fields (a table) holds them as columns
const HOLDER_ROLES: Record<DataRole, HolderRole> = {
    input: 'input',
    output: 'output',
    contains: 'contains',
    provides: 'provided',
    receives: 'received',
    uses: 'endpoint'
};

// Information is always identified by its id; the name is only used to show it
export type InformationKind = 'field' | 'object';

export interface ChainStep {
    resourceId: string;
    side?: 'input' | 'output';
    // Which entry of that side, when the information is there more than once
    entryId?: string;
    // The step is a resource drawn as a row inside the resource: a script that moves the information on, a file, or an
    // endpoint (dashboard, map, ...) where it is used
    componentId?: string;
}

// A flow between two steps. carriedByObjectIds is empty when the information travels on its own
export interface ChainEdge {
    source: ChainStep;
    target: ChainStep;
    carriedByObjectIds: string[];
    // The source has to reach this step, but it is not known how yet
    unconnected?: boolean;
    // The information goes through these apis of the source
    apiIds?: string[];
}

export interface ChainStepView extends ChainStep {
    // Names of the InformationObjects the information is in at this step
    objectNames: string[];
    // The problems at this step, the worst first
    problems: ChainProblem[];
    // This step is the source of the information
    isSource: boolean;
}

export interface ChainLinkView {
    // Names of the InformationObjects that carry the information to the next step
    objectNames: string[];
    // It is not known yet how the information gets to the next step
    unconnected: boolean;
    // The urls of the apis the information goes through
    apiUrls: string[];
}

// One path through the chain, from a start (nothing flows into it) to an end (nothing flows out of it)
export interface Chain {
    steps: ChainStepView[];
    // links[i] connects steps[i] to steps[i + 1]
    links: ChainLinkView[];
}

// The paths merged for showing them: what paths share from their start is one step, that splits where they go apart
export interface ChainBranch {
    step: ChainStepView;
    // How the information gets here from the previous step; undefined at the start
    link?: ChainLinkView;
    children: ChainBranch[];
}

// How a place holds the information:
// - input / output: an application, or a script (componentId is set), takes it in or produces it
// - column: a column of a table
// - provided / received: an external element provides it, or it is sent to an external element
// - contains: a file in a file location contains it
// - endpoint: an endpoint uses it
export type HolderRole = 'input' | 'output' | 'column' | 'provided' | 'received' | 'contains' | 'endpoint';

export interface ChainHolder {
    resourceId: string;
    componentId?: string;
    role: HolderRole;
    // The data section of the resource it is in
    dataSection: DataSection;
    // The entry, when the information is there more than once: each is a place of its own
    entryId?: string;
}

// What can be wrong at a step is what the information problems service finds at that place. Only the chain knows the
// whole route, so it finds sourceNotHeld, sourceMissing and notConnected itself. The service finds noSource at the places
// where the information starts, the chain once for the information as a whole
export interface ChainProblem {
    kind: ProblemKind;
    severity: ProblemSeverity;
    // For the user. It names the place
    text: string;
    // The step of the chain where the problem is; undefined when it is about the information as a whole
    stepKey?: string;
}

// complete: a source is set and there are no problems. broken: there is an error.
// noSource: there is no error, but no source is set. warning: a source is set, but there are other warnings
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

// A problem that only the chain finds, since it knows the whole route
function toRouteProblem(kind: ProblemKind, text: string, stepKey?: string): ChainProblem {
    return { kind, severity: getSeverity(kind), text, stepKey };
}

// The chain of a piece of information through the architecture: the flows it travels through (a script is a step
// like any other: CRM -> script -> table), the endpoints on the way, every place that holds it, and what is
// wrong on the way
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
        // In an object it has flows of its own as well, next to those of the object
        const flows = informationFlowStore.getInformationFlows(id);
        // Only flows link the steps: where no flow goes, the chain stops
        const edges = getEdges(flows);
        const knownProblems = getKnownProblems(kind, id, source, flows, holders);

        const steps = new Map<string, ChainStep>();
        edges.forEach(edge => {
            steps.set(stepKey(edge.source), edge.source);
            steps.set(stepKey(edge.target), edge.target);
        });

        const holderSteps = holders.map(holderToStep);
        const sourceStep = source && resourceStore.getResource(source.resourceId) ? getSourceStep(source, id) : undefined;
        const flowEdges = sourceStep ? toSourceFlow(edges, sourceStep) : edges;
        const flowKeys = new Set(flowEdges.flatMap(edge => [stepKey(edge.source), stepKey(edge.target)]));
        const ownInputKey = sourceStep?.side === 'output' ? stepKey({ resourceId: sourceStep.resourceId, side: 'input' }) : undefined;

        // Places that hold the information without any flow still show: as a chain of their own,
        // or with a source as the next thing to connect to it
        const looseSteps = new Map<string, ChainStep>();
        [...holderSteps, ...(sourceStep ? [sourceStep] : [])]
            .filter(step => !flowKeys.has(stepKey(step)) && stepKey(step) !== ownInputKey)
            .forEach(step => looseSteps.set(stepKey(step), step));
        looseSteps.forEach((step, key) => steps.set(key, step));

        const unconnectedSteps = sourceStep ? getUnconnectedSteps(sourceStep, flowEdges, [...looseSteps.values()]) : [];
        const unconnectedEdges: ChainEdge[] = unconnectedSteps.map(target => ({ source: sourceStep!, target, carriedByObjectIds: [], unconnected: true }));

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

    // An application has the information to send on at its output; anything else is its own step (a file is a row in its file location)
    function getSourceStep(source: InformationSource, informationId: string): ChainStep {
        if (resourceStore.getResource(source.resourceId)?.type !== 'application') return getPartStep(source.resourceId);
        // When it is there more than once, it starts at the one that nothing brings
        const entries = resourceStore.getEntries(source.resourceId, 'output').filter(entry => entry.informationId === informationId);
        const entry = entries.find(candidate => !informationFlowStore.getFlowsIntoEntry(candidate.entryId).length) ?? entries[0];
        return toSideStep(source.resourceId, 'output', entry?.entryId);
    }

    // The entry, when the same information is in the data section more than once; otherwise the data section says enough
    function getRepeatedEntryId(resourceId: string, dataSection: DataSection, entryId: string | undefined) {
        const entries = resourceStore.getEntries(resourceId, dataSection);
        const entry = entries.find(candidate => candidate.entryId === entryId);
        if (!entry) return undefined;
        return entries.filter(candidate => candidate.informationId === entry.informationId).length > 1 ? entryId : undefined;
    }

    // The input or output of an application as a step
    function toSideStep(resourceId: string, side: 'input' | 'output', entryId: string | undefined): ChainStep {
        const repeated = getRepeatedEntryId(resourceId, side, entryId);
        return repeated ? { resourceId, side, entryId: repeated } : { resourceId, side };
    }

    // An application that is the source can also have the information as an input: without anything feeding that
    // input it says nothing about the route, so it is left out
    function toSourceFlow(edges: ChainEdge[], sourceStep: ChainStep): ChainEdge[] {
        const flow = edges.filter(edge => stepKey(edge.source) !== stepKey(edge.target));
        if (sourceStep.side !== 'output') return flow;

        const sourceKey = stepKey(sourceStep);
        const inputKey = stepKey({ resourceId: sourceStep.resourceId, side: 'input' });
        const isOwnInput = !flow.some(edge => stepKey(edge.target) === inputKey) &&
            flow.every(edge => stepKey(edge.source) !== inputKey || stepKey(edge.target) === sourceKey);
        return isOwnInput ? flow.filter(edge => stepKey(edge.source) !== inputKey) : flow;
    }

    // The first steps of everything the source does not reach: these get a dashed arrow from the source.
    // Steps that only a loop leads to have no first step, so the first of them that is left is used
    function getUnconnectedSteps(sourceStep: ChainStep, edges: ChainEdge[], looseSteps: ChainStep[]): ChainStep[] {
        const steps = new Map<string, ChainStep>(looseSteps.map(step => [stepKey(step), step]));
        const next = new Map<string, string[]>();
        const hasIncoming = new Set<string>();
        for (const edge of edges) {
            steps.set(stepKey(edge.source), edge.source);
            steps.set(stepKey(edge.target), edge.target);
            hasIncoming.add(stepKey(edge.target));
            next.set(stepKey(edge.source), [...(next.get(stepKey(edge.source)) ?? []), stepKey(edge.target)]);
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

    // A flow inside a script goes from the script to itself: a script is one step, so it adds no edge. Inside an
    // application it goes from its input to its output, two steps
    function withoutLoops(edges: ChainEdge[]) {
        return edges.filter(edge => stepKey(edge.source) !== stepKey(edge.target));
    }

    // A flow that goes along with the flow of an object is carried by that object
    function getEdges(flows: InformationFlow[]): ChainEdge[] {
        return withoutLoops(flows.map(flow => flowToEdge(flow, getCarryingFlow(flow)?.informationId)));
    }

    // The step of a part: a resource drawn as a row (a script, a file) is a step inside its parent. A table is still a
    // step of its own, like a resource
    function getPartStep(partId: string): ChainStep {
        const resource = resourceStore.getResource(partId);
        if (!resource?.parentId || getDisplay(resource) !== 'row') return { resourceId: partId };
        return { resourceId: resource.parentId, componentId: partId };
    }

    // The part a step or holder is: a script (or file) itself, otherwise the resource
    function getPartId(place: { resourceId: string, componentId?: string }) {
        return place.componentId ?? place.resourceId;
    }

    // A flow inside one application or script goes from its input to its output.
    // A flow between two resources goes from the output of the source to the input of the target. A script or
    // file is a step of its own, inside its resource. Through an api connection the link shows the api
    function flowToEdge(flow: InformationFlow, carriedByObjectId?: string): ChainEdge {
        const toStep = (end: FlowEnd) => resourceStore.getResource(end.resourceId)?.type === 'application'
            ? toSideStep(end.resourceId, end.dataSection as 'input' | 'output', end.entryId)
            : getPartStep(end.resourceId);
        const source = toStep(flow.source);
        const target = toStep(flow.target);

        const connection = connectionStore.getConnection(flow.connectionId);
        return {
            source,
            target,
            carriedByObjectIds: carriedByObjectId ? [carriedByObjectId] : [],
            apiIds: connection?.kind === 'api' ? [connection.apiId] : []
        };
    }

    // The objects the information is in at this step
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

    // Returns every path from a start (nothing flows into it) to an end (nothing flows out of it).
    // looseSteps: steps without any edge, each one a chain of its own.
    // sourceKey: the source, which is then the one start of every path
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
        // The same hop can exist on its own and in one or more objects; they are merged into one link
        const linkObjectIds = new Map<string, Set<string>>();
        const unconnectedLinks = new Set<string>();
        const linkApiIds = new Map<string, Set<string>>();

        for (const edge of edges) {
            const sourceKey = stepKey(edge.source);
            const targetKey = stepKey(edge.target);

            steps.set(sourceKey, edge.source);
            steps.set(targetKey, edge.target);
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
            const targets = (next.get(key) ?? []).filter(target => !currentPath.includes(target));

            if (targets.length === 0) {
                chains.push(toChain(currentPath));
                return;
            }
            for (const target of targets) {
                walk(target, currentPath);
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

    // The step of the chain a place is: an application has an input and an output side
    function holderToStep(holder: ChainHolder): ChainStep {
        if (holder.componentId) return { resourceId: holder.resourceId, componentId: holder.componentId };
        if (holder.role === 'input' || holder.role === 'output') return toSideStep(holder.resourceId, holder.role, holder.entryId);
        return { resourceId: holder.resourceId };
    }

    // The places in a data section that hold the information, loose or in an object. Information that is there more than
    // once has a place for each
    function toHolders(place: Omit<ChainHolder, 'entryId'>, partId: string, id: string): ChainHolder[] {
        const entries = resourceStore.getEntries(partId, place.dataSection).filter(entry => entry.informationId === id);
        return entries.map(({ entryId }) => entries.length > 1 ? { ...place, entryId } : { ...place });
    }

    // Every place that holds the information: applications, tables, external elements, scripts, files and endpoints
    function getHolders(kind: InformationKind, id: string): ChainHolder[] {
        const holders: ChainHolder[] = [];
        // Every data section of every resource. A resource drawn as a row (a script, a file) is a place inside its parent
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
                // A table only has fields: it holds an object when it has a column for each of the fields of the object
                const { fieldIds } = resourceStore.getDataSection(resource, dataSection.name);
                if (objectFieldIds.every(fieldId => fieldIds.includes(fieldId))) {
                    holders.push({ ...place, role, dataSection: dataSection.name });
                }
            }
        }

        return holders;
    }

    // Whether the part has the information to send on: anything but taking it in or using it in an endpoint.
    // A database has what its tables have, a resource what its scripts and files have; a script or file only what it
    // has itself
    function partProvides(holders: ChainHolder[], partId: string) {
        return holders.some(holder =>
            (holder.componentId === partId || holder.resourceId === partId || partService.getContainerId(holder.resourceId) === partId) &&
            holder.role !== 'input' && holder.role !== 'endpoint'
        );
    }

    // ---- Problems ----

    // The problems of the information at a place, and of what is in it there. A table has no entry for an object, only
    // columns: there they are the problems of the columns that make it hold the object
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

        // The source: set, still in the architecture, and holding the information. An application also has what its scripts have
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

        // What is wrong at each place, as in the details
        for (const holder of holders) {
            const place = getPlaceLabel(holder);
            const key = stepKey(holderToStep(holder));
            problems.push(...getHolderProblems(kind, id, holder).map(problem =>
                ({ kind: problem.kind, severity: problem.severity, text: `${place}: ${problem.text}`, stepKey: key })));
        }

        // A resource that sends the information on, but no longer has it. Within an application or script the
        // information goes from the input to the output, so there the input has to have it
        const missingAt = new Set<string>();
        for (const flow of flows) {
            const isForwarded = flow.source.resourceId === flow.target.resourceId;
            const has = isForwarded
                ? holders.some(holder => getPartId(holder) === flow.source.resourceId && holder.role === 'input')
                : partProvides(holders, flow.source.resourceId);
            if (has) continue;

            const step = flowToEdge(flow).source;
            const key = stepKey(step);
            if (missingAt.has(key)) continue;
            missingAt.add(key);
            problems.push(toRouteProblem('sourceMissing', `${getStepLabel(step)} sends this ${noun} on, but no longer has it`, key));
        }

        return problems;
    }

    // The places of which it is not known how the information gets there from the source: those that cannot receive it,
    // and the first steps of what the source does not reach. One gap gives one message, so not where an error already
    // says that the route is broken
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
        // One per step. A place that cannot receive is named with its data section, since its step can be reached in another one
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
                // At another place in the source itself nothing has to bring it
                && getPartId(step) !== getPartId(sourceStep))
            .map(([key, { label }]) => toRouteProblem('notConnected',
                `It is not known yet how this ${kind} gets from ${getStepLabel(sourceStep)} to ${label}`, key));
    }

    // ---- Showing steps ----

    // A row inside a resource with the type it is: "Sales (endpoint in CRM)"
    function getStepLabel(step: ChainStep) {
        const name = resourceStore.getResource(step.resourceId)?.name ?? 'Unknown resource';
        if (step.componentId) {
            const component = resourceStore.getResource(step.componentId);
            if (!component) return `Unknown part of ${name}`;
            return `${component.name} (${getTypeLabel(component.type).toLowerCase()} in ${name})`;
        }
        return step.side ? `${name} (${step.side})` : name;
    }

    // The step a place is, with its data section when the step stands for more than one: "Import (script in CRM), input"
    function getPlaceLabel(holder: ChainHolder) {
        const step = holderToStep(holder);
        const type = resourceStore.getResource(getPartId(holder))?.type;
        const section = type && findDataSection(type, holder.dataSection);
        if (step.side || !section || getDataSectionNames(type).length < 2) return getStepLabel(step);
        return `${getStepLabel(step)}, ${section.label.toLowerCase()}`;
    }

    // The icon of the row inside the resource (a script, a file, an endpoint), otherwise of the resource
    function getStepIcon(step: ChainStep) {
        const component = resourceStore.getResource(step.componentId);
        if (component) return getResourceIcon(component);
        const resource = resourceStore.getResource(step.resourceId);
        return resource ? getResourceIcon(resource) : 'pi pi-box';
    }

    // The type of the row inside the resource the step is, if it is one
    function getStepComponentType(step: ChainStep): ResourceType | undefined {
        return resourceStore.getResource(step.componentId)?.type;
    }

    return { getChain, getStepLabel, getStepIcon, getStepComponentType };
}
