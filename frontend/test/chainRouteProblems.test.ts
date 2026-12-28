import { beforeEach, describe, expect, it } from 'vitest';

import { stepKey, useInformationChainService, type ChainStep } from '../src/services/informationChain.service';
import { useInformationProblemsService } from '../src/services/informationProblems.service';
import { useResourceStore } from '../src/stores/resources/resource.store';
import { createLandscape } from './helpers/landscape';

// The problems only a whole route can have: how the information gets from its source to the places that have it

let landscape: ReturnType<typeof createLandscape>;
let appA: string;
let appB: string;
let appC: string;

beforeEach(() => {
    landscape = createLandscape();
    [appA, appB, appC] = ['App A', 'App B', 'App C'].map(name => landscape.addResource('application', name)) as [string, string, string];
});

type Information = ReturnType<typeof landscape.addField>;

function getChain({ kind, id }: Information) {
    return useInformationChainService().getChain(kind, id)!;
}

// Every problem in the chain with the step it is at; undefined when it is about the information as a whole
function getProblems(information: Information) {
    return getChain(information).problems.map(({ kind, severity, stepKey: at }) => ({ kind, severity, at }));
}

const input = (resourceId: string): ChainStep => ({ resourceId, side: 'input' });
const output = (resourceId: string): ChainStep => ({ resourceId, side: 'output' });

function getUnconnectedTargets(information: Information) {
    return getChain(information).chains.flatMap(chain => chain.steps.slice(1).filter((_, index) => chain.links[index]!.unconnected)).map(stepKey);
}

describe('a place that receives, has the information, and is not reached from the source', () => {
    it('gives one error that names the source, and keeps the dashed arrow', () => {
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        landscape.put(appB, 'input', email);

        expect(getProblems(email).filter(({ at }) => at === stepKey(input(appB)))).toEqual([
            { kind: 'notBrought', severity: 'error', at: stepKey(input(appB)) }
        ]);
        expect(getChain(email).problems.find(({ kind }) => kind === 'notBrought')!.text).toContain('from App A');
        expect(getUnconnectedTargets(email)).toEqual([stepKey(input(appB))]);
    });

    it('gives it only where the route starts, not at every place after that', () => {
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        const [inB, outB] = [landscape.put(appB, 'input', email), landscape.put(appB, 'output', email)];
        landscape.send(inB, outB);
        landscape.send(outB, landscape.put(appC, 'input', email), landscape.connect(appB, appC));

        expect(getProblems(email)).toEqual([
            { kind: 'notUsed', severity: 'warning', at: stepKey(output(appA)) },
            { kind: 'notBrought', severity: 'error', at: stepKey(input(appB)) }
        ]);
    });

    it('gives nothing when the source reaches it', () => {
        const email = landscape.addField('email', appA);
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appB, 'input', email), landscape.connect(appA, appB));

        expect(getProblems(email)).toEqual([]);
        expect(getUnconnectedTargets(email)).toEqual([]);
        expect(getChain(email).status).toBe('complete');
    });
});

describe('a place that cannot receive', () => {
    it('gives a warning, in the chain only, when it has the information while another resource is the source', () => {
        const supplier = landscape.addResource('external', 'Supplier');
        const email = landscape.addField('email', appA);
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appB, 'input', email), landscape.connect(appA, appB));
        const atSupplier = landscape.put(supplier, 'provides', email);
        landscape.send(atSupplier, landscape.put(appC, 'input', email), landscape.connect(supplier, appC));

        expect(getProblems(email)).toEqual([{ kind: 'notConnected', severity: 'warning', at: stepKey({ resourceId: supplier }) }]);
        expect(getUnconnectedTargets(email)).toEqual([stepKey({ resourceId: supplier })]);
        expect(getChain(email).status).toBe('warning');
        expect(useInformationProblemsService().getEntryProblems(supplier, 'provides', atSupplier)).toEqual([]);
    });

    it('gives that warning as well when the information also gets to another data section there', () => {
        const supplier = landscape.addResource('external', 'Supplier');
        const email = landscape.addField('email', appA);
        landscape.send(landscape.put(appA, 'output', email), landscape.put(supplier, 'receives', email), landscape.connect(appA, supplier));
        landscape.send(landscape.put(supplier, 'provides', email), landscape.put(appC, 'input', email), landscape.connect(supplier, appC));

        expect(getProblems(email)).toEqual([{ kind: 'notConnected', severity: 'warning', at: stepKey({ resourceId: supplier }) }]);
    });

    it('gives nothing when it is the source', () => {
        const supplier = landscape.addResource('external', 'Supplier');
        const email = landscape.addField('email', supplier);
        landscape.send(landscape.put(supplier, 'provides', email), landscape.put(appC, 'input', email), landscape.connect(supplier, appC));

        expect(getProblems(email)).toEqual([]);
    });
});

describe('the source', () => {
    it('gives an error about the information as a whole when it does not have it', () => {
        const email = landscape.addField('email', appA);
        const atB = landscape.put(appB, 'input', email);

        expect(getProblems(email).filter(({ at }) => !at)).toEqual([{ kind: 'sourceNotHeld', severity: 'error', at: undefined }]);
        // The details do not have it: there only the gap itself shows
        expect(useInformationProblemsService().getEntryProblems(appB, 'input', atB).map(({ kind }) => kind)).toEqual(['notBrought']);
    });

    it('gives no such error when it has it', () => {
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        landscape.put(appB, 'input', email);

        expect(getProblems(email).map(({ kind }) => kind)).not.toContain('sourceNotHeld');
    });

    it('is not asked how the information gets to a second place in the source itself', () => {
        const email = landscape.addField('email', appA);
        for (const receiver of [appB, appC]) {
            landscape.send(landscape.put(appA, 'output', email), landscape.put(receiver, 'input', email), landscape.connect(appA, receiver));
        }

        expect(getProblems(email)).toEqual([]);
    });
});

describe('a resource that sends the information on', () => {
    // App A sends email to App B, which sends it on to App C
    function sendOn() {
        const email = landscape.addField('email', appA);
        const [inB, outB, inC] = [landscape.put(appB, 'input', email), landscape.put(appB, 'output', email), landscape.put(appC, 'input', email)];
        landscape.send(landscape.put(appA, 'output', email), inB, landscape.connect(appA, appB));
        landscape.send(outB, inC, landscape.connect(appB, appC));
        return { email, inB, outB, inC };
    }

    it('gives one error, in the chain only, when it no longer has it', () => {
        const { email, inC } = sendOn();
        useResourceStore().getResource(appB)!.information.output = [];

        expect(getProblems(email)).toEqual([{ kind: 'sourceMissing', severity: 'error', at: stepKey(output(appB)) }]);
        expect(getUnconnectedTargets(email)).toEqual([stepKey(output(appB))]);
        expect(useInformationProblemsService().getEntryProblems(appC, 'input', inC)).toEqual([]);
    });

    it('gives nothing when it still has it', () => {
        const { email, inB, outB } = sendOn();
        landscape.send(inB, outB);

        expect(getProblems(email)).toEqual([]);
    });
});

describe('a table that holds an object by its columns', () => {
    // Only fields can go to a table, so whether they get there says it all
    it.each([
        { sent: true, problems: [] },
        { sent: false, problems: ['notBrought', 'notUsed'] }
    ])('only has the problems of the columns: sent $sent', ({ sent, problems }) => {
        const table = landscape.addResource('table', 'Customers', landscape.addResource('database', 'Database'));
        const email = landscape.addField('email', appA);
        const form = landscape.addObject('Form', [email], appA);
        const emailAtA = landscape.put(appA, 'output', email, landscape.put(appA, 'output', form));
        const column = landscape.put(table, 'contains', email);
        if (sent) landscape.send(emailAtA, column, landscape.connect(appA, table));

        expect([...new Set(getProblems(form).map(({ kind }) => kind))].sort()).toEqual(problems);
    });
});
