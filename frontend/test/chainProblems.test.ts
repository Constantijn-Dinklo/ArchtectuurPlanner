import { beforeEach, describe, expect, it } from 'vitest';

import { stepKey, useInformationChainService, type ChainStep, type InformationKind } from '../src/services/informationChain.service';
import { useInformationProblemsService } from '../src/services/informationProblems.service';
import { useResourceStore } from '../src/stores/resources/resource.store';
import { getDataSectionNames, type DataSection } from '../src/types/resource.type';
import { createLandscape } from './helpers/landscape';

let landscape: ReturnType<typeof createLandscape>;

beforeEach(() => {
    landscape = createLandscape();
});

function getChain({ kind, id }: { kind: InformationKind, id: string }) {
    return useInformationChainService().getChain(kind, id)!;
}

// The problems that are shown at a step, wherever the step is drawn
function getStepProblems(information: { kind: InformationKind, id: string }, step: ChainStep) {
    return getChain(information).chains.flatMap(chain => chain.steps).find(candidate => stepKey(candidate) === stepKey(step))!.problems;
}

const toKinds = (problems: { kind: string, severity: string }[]) => problems.map(({ kind, severity }) => ({ kind, severity }));

describe('a step in the chain', () => {
    it('has an error when nothing brings it there and another resource is the source', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        landscape.put(appB, 'input', email);

        expect(toKinds(getStepProblems(email, { resourceId: appB, side: 'input' }))).toContainEqual({ kind: 'notBrought', severity: 'error' });
        expect(getChain(email).status).toBe('broken');
    });

    it('has a warning when nothing uses an output, which does not break the chain', () => {
        const appA = landscape.addResource('application', 'App A');
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);

        expect(toKinds(getStepProblems(email, { resourceId: appA, side: 'output' }))).toEqual([{ kind: 'notUsed', severity: 'warning' }]);
        expect(getChain(email).status).toBe('warning');
    });

    it('has that warning at the source as well when it is not known how another place gets it from there', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        landscape.put(appB, 'input', email);

        expect(getChain(email).chains[0]!.links[0]!.unconnected).toBe(true);
        expect(toKinds(getStepProblems(email, { resourceId: appA, side: 'output' }))).toEqual([{ kind: 'notUsed', severity: 'warning' }]);
    });

    it('has that warning for a script and for what an external element provides as well', () => {
        const appA = landscape.addResource('application', 'App A');
        const script = landscape.addResource('script', 'Export', appA);
        const supplier = landscape.addResource('external', 'Supplier');
        const email = landscape.addField('email', script);
        const phone = landscape.addField('phone', supplier);
        landscape.put(script, 'output', email);
        landscape.put(supplier, 'provides', phone);

        expect(toKinds(getStepProblems(email, { resourceId: appA, componentId: script }))).toEqual([{ kind: 'notUsed', severity: 'warning' }]);
        expect(toKinds(getStepProblems(phone, { resourceId: supplier }))).toEqual([{ kind: 'notUsed', severity: 'warning' }]);
    });

    it.each([
        { carried: false, problems: [{ kind: 'notCarried', severity: 'error' }], status: 'broken' },
        { carried: true, problems: [], status: 'complete' }
    ])('knows whether the api it is sent through carries it: $carried', ({ carried, problems, status }) => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = landscape.addField('email', appA);
        const connection = landscape.connect(appA, appB, landscape.addApi(appA, carried ? [email] : []));
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appB, 'input', email), connection);

        expect(toKinds(getStepProblems(email, { resourceId: appB, side: 'input' }))).toEqual(problems);
        expect(getChain(email).status).toBe(status);
    });

    it('shows the problems of all data sections it stands for, the worst first', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const script = landscape.addResource('script', 'Import', appB);
        const email = landscape.addField('email', appA);
        const connection = landscape.connect(appA, script, landscape.addApi(appA, []));
        const atInput = landscape.put(script, 'input', email);
        const atOutput = landscape.put(script, 'output', email);
        landscape.send(atInput, atOutput);
        landscape.send(landscape.put(appA, 'output', email), atInput, connection);

        expect(toKinds(getStepProblems(email, { resourceId: appB, componentId: script }))).toEqual([
            { kind: 'notCarried', severity: 'error' },
            { kind: 'notUsed', severity: 'warning' }
        ]);
    });
});

describe('without a source', () => {
    it('the chain says so once at the top, and otherwise only at the places where the information starts', () => {
        const [appA, appB, appC] = ['App A', 'App B', 'App C'].map(name => landscape.addResource('application', name)) as [string, string, string];
        const email = landscape.addField('email');
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appB, 'input', email), landscape.connect(appA, appB));
        landscape.put(appC, 'input', email);

        const { problems, status } = getChain(email);
        expect(status).toBe('noSource');
        expect(problems.every(problem => problem.kind === 'noSource' && problem.severity === 'warning')).toBe(true);
        expect(problems.map(problem => problem.stepKey)).toEqual([
            undefined,
            stepKey({ resourceId: appA, side: 'output' }),
            stepKey({ resourceId: appC, side: 'input' })
        ]);
    });
});

describe('the chain of an object', () => {
    // App A sends Form to App B, but only App B has phone in it, which has to come from App A when that is its source
    function sendForm(phoneSource?: 'App A') {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const phone = landscape.addField('phone', phoneSource && appA);
        const form = landscape.addObject('Form', [phone], appA);
        const formAtB = landscape.put(appB, 'input', form);
        landscape.put(appB, 'input', phone, formAtB);
        landscape.send(landscape.put(appA, 'output', form), formAtB, landscape.connect(appA, appB));
        return { appA, appB, form };
    }

    it('shows the problems of what is in it at the place where they are, naming the part', () => {
        const { appA, appB, form } = sendForm('App A');

        const problems = getStepProblems(form, { resourceId: appB, side: 'input' });
        expect(toKinds(problems)).toEqual([{ kind: 'notBrought', severity: 'error' }]);
        expect(problems[0]!.text).toContain('phone');
        expect(getStepProblems(form, { resourceId: appA, side: 'output' })).toEqual([]);
    });

    it('is not without a source when only a part of it is', () => {
        const { form } = sendForm();

        expect(toKinds(getChain(form).problems)).toEqual([{ kind: 'noSource', severity: 'warning' }]);
        expect(getChain(form).status).toBe('warning');
    });

    it('shows the problems of its columns at a table that holds it', () => {
        const appA = landscape.addResource('application', 'App A');
        const table = landscape.addResource('table', 'Customers', landscape.addResource('database', 'Database'));
        const phone = landscape.addField('phone', appA);
        const form = landscape.addObject('Form', [phone], appA);
        landscape.put(table, 'contains', phone);

        const problems = getStepProblems(form, { resourceId: table });
        expect(toKinds(problems)).toContainEqual({ kind: 'notBrought', severity: 'error' });
        expect(problems[0]!.text).toContain('phone');
    });
});

it('the chain and the details give the same problems with the same severities at every place', () => {
    const appA = landscape.addResource('application', 'App A');
    const appB = landscape.addResource('application', 'App B');
    const script = landscape.addResource('script', 'Import', appB);
    const dashboard = landscape.addResource('endpoint', 'Dashboard', appB);
    const supplier = landscape.addResource('external', 'Supplier');
    const file = landscape.addResource('file', 'Export', landscape.addResource('fileLocation', 'Share'));
    const email = landscape.addField('email', appA);
    const phone = landscape.addField('phone');
    const form = landscape.addObject('Form', [email, phone], appA);
    const order = landscape.addObject('Order', [form], appA);
    const everything = [email, phone, form, order];
    const table = landscape.addResource('table', 'Customers', landscape.addResource('database', 'Database'));

    // App A sends the form to App B through an api that leaves out phone, and nothing is sent on from there
    const formAtA = landscape.put(appA, 'output', form);
    const formAtB = landscape.put(appB, 'input', form);
    const connection = landscape.connect(appA, appB, landscape.addApi(appA, [form]));
    landscape.send(formAtA, formAtB, connection);
    landscape.send(landscape.put(appA, 'output', phone, formAtA), landscape.put(appB, 'input', phone, formAtB), connection);
    // Nothing brings email to these, the second time at App B, and nothing uses it at the script and the supplier
    landscape.put(appB, 'input', email, formAtB);
    landscape.put(appB, 'input', email);
    landscape.put(script, 'input', email);
    landscape.put(script, 'output', email);
    landscape.put(dashboard, 'uses', email);
    landscape.put(supplier, 'provides', email);
    landscape.put(supplier, 'receives', phone);
    // An object in an object, and a table
    const orderInFile = landscape.put(file, 'contains', order);
    landscape.put(file, 'contains', email, landscape.put(file, 'contains', form, orderInFile));
    landscape.put(table, 'contains', phone);

    const resourceStore = useResourceStore();
    const problemsService = useInformationProblemsService();

    // The step a data section is drawn as; information that is there twice is a step for each
    function toStep(resourceId: string, dataSection: DataSection, entryId?: string): ChainStep {
        const { type, parentId } = resourceStore.getResource(resourceId)!;
        if (type === 'application') return { resourceId, side: dataSection as 'input' | 'output', entryId };
        return parentId && type !== 'table' ? { resourceId: parentId, componentId: resourceId } : { resourceId };
    }

    const inDetails = everything.map(({ id }) => resourceStore.resources
        .flatMap(resource => getDataSectionNames(resource.type).flatMap(dataSection => {
            const entries = resourceStore.getEntries(resource, dataSection).filter(entry => entry.informationId === id);
            return entries.flatMap(entry => problemsService.getEntryProblems(resource.id, dataSection, entry).map(({ kind, severity }) =>
                `${stepKey(toStep(resource.id, dataSection, entries.length > 1 ? entry.entryId : undefined))} ${kind} ${severity}`));
        })).sort());
    // What the steps show, each once, without what only a whole route can have
    const inChain = everything.map(information => {
        const steps = new Map(getChain(information).chains.flatMap(chain => chain.steps).map(step => [stepKey(step), step]));
        return [...steps].flatMap(([key, step]) => step.problems
            .filter(problem => problem.kind !== 'notConnected')
            .map(({ kind, severity }) => `${key} ${kind} ${severity}`)).sort();
    });

    expect(inChain).toEqual(inDetails);
    for (const problem of ['notBrought error', 'noSource warning', 'notCarried error', 'notUsed warning']) {
        expect(inChain.flat().some(line => line.endsWith(problem))).toBe(true);
    }
});
