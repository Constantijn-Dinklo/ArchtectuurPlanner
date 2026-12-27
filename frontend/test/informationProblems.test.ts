import { beforeEach, describe, expect, it } from 'vitest';

import { getProblemsText, getWorstSeverity, useInformationProblemsService } from '../src/services/informationProblems.service';
import { useResourceStore } from '../src/stores/resources/resource.store';
import type { DataSection, Entry } from '../src/types/resource.type';
import { createLandscape } from './helpers/landscape';

let landscape: ReturnType<typeof createLandscape>;

beforeEach(() => {
    landscape = createLandscape();
});

// The kind and severity of each problem of the entry, in the order they are shown
function getProblems(resourceId: string, dataSection: DataSection, entry: Entry) {
    return useInformationProblemsService().getEntryProblems(resourceId, dataSection, entry)
        .map(({ kind, severity }) => ({ kind, severity }));
}

describe('nothing brings it here', () => {
    it('is an error when another resource is the source', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = landscape.put(appB, 'input', landscape.addField('email', appA));

        expect(getProblems(appB, 'input', email)).toEqual([{ kind: 'notBrought', severity: 'error' }]);
    });

    it('is a warning when there is no source', () => {
        const appB = landscape.addResource('application', 'App B');
        const email = landscape.put(appB, 'input', landscape.addField('email'));

        expect(getProblems(appB, 'input', email)).toEqual([{ kind: 'noSource', severity: 'warning' }]);
    });

    it('is no problem at the source itself', () => {
        const appA = landscape.addResource('application', 'App A');
        const email = landscape.put(appA, 'input', landscape.addField('email', appA));

        expect(getProblems(appA, 'input', email)).toEqual([]);
    });

    it('is no problem when a flow brings it, also without a source', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const field = landscape.addField('email');
        const email = landscape.put(appB, 'input', field);
        landscape.send(landscape.put(appA, 'output', field), email, landscape.connect(appA, appB));

        expect(getProblems(appB, 'input', email)).toEqual([]);
    });

    // Both are sent on, so only the missing flow into it can be a problem
    it('is not reported where nothing can flow in, but no source still is', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const supplier = landscape.addResource('external', 'Supplier');
        const connection = landscape.connect(supplier, appB);
        const provide = (source?: string) => {
            const field = landscape.addField('email', source);
            const entry = landscape.put(supplier, 'provides', field);
            landscape.send(entry, landscape.put(appB, 'input', field), connection);
            return entry;
        };

        expect(getProblems(supplier, 'provides', provide(appA))).toEqual([]);
        expect(getProblems(supplier, 'provides', provide())).toEqual([{ kind: 'noSource', severity: 'warning' }]);
    });
});

describe('sent through an api that does not carry it', () => {
    // App A sends email to App B, through an api that carries what is given
    function sendThroughApi(carriesEmail: boolean) {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const field = landscape.addField('email', appA);
        const email = landscape.put(appB, 'input', field);
        const api = landscape.addApi(appA, carriesEmail ? [field] : []);
        landscape.send(landscape.put(appA, 'output', field), email, landscape.connect(appA, appB, api));
        return { appB, field, email };
    }

    it('is an error', () => {
        const { appB, email } = sendThroughApi(false);

        expect(getProblems(appB, 'input', email)).toEqual([{ kind: 'notCarried', severity: 'error' }]);
    });

    it('is no problem when the api carries it', () => {
        const { appB, email } = sendThroughApi(true);

        expect(getProblems(appB, 'input', email)).toEqual([]);
    });

    it('is not hidden by another flow that is fine', () => {
        const { appB, field, email } = sendThroughApi(false);
        const appC = landscape.addResource('application', 'App C');
        landscape.send(landscape.put(appC, 'output', field), email, landscape.connect(appC, appB));

        expect(getProblems(appB, 'input', email)).toEqual([{ kind: 'notCarried', severity: 'error' }]);
    });

    it('is there for each flow it is wrong for, one per line', () => {
        const { appB, field, email } = sendThroughApi(false);
        const appC = landscape.addResource('application', 'App C');
        const api = landscape.addApi(appC, []);
        landscape.send(landscape.put(appC, 'output', field), email, landscape.connect(appC, appB, api));

        const problems = useInformationProblemsService().getEntryProblems(appB, 'input', email);
        expect(problems.map(problem => problem.kind)).toEqual(['notCarried', 'notCarried']);
        const lines = getProblemsText(problems)!.split('\n');
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain('App A');
        expect(lines[1]).toContain('App C');
    });

    it('is an error for the part of an object that the api leaves out, and so for the object', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const name = landscape.addField('name', appA);
        const form = landscape.addObject('Form', [name], appA);
        const connection = landscape.connect(appA, appB, landscape.addApi(appA, [form]));
        const formAtA = landscape.put(appA, 'output', form);
        const formAtB = landscape.put(appB, 'input', form);
        const nameAtB = landscape.put(appB, 'input', name, formAtB);
        landscape.send(formAtA, formAtB, connection);
        landscape.send(landscape.put(appA, 'output', name, formAtA), nameAtB, connection);

        const problems = useInformationProblemsService().getEntryProblems(appB, 'input', formAtB);
        expect(problems.map(({ kind, place }) => [kind, place.entryId])).toEqual([['notCarried', nameAtB.entryId]]);
    });
});

describe('nothing uses it', () => {
    it.each([
        { type: 'application', dataSection: 'output' },
        { type: 'script', dataSection: 'output' },
        { type: 'external', dataSection: 'provides' }
    ] as const)('is a warning for what is in the $dataSection of the $type', ({ type, dataSection }) => {
        const sender = landscape.addResource(type, 'Sender');
        const email = landscape.put(sender, dataSection, landscape.addField('email', sender));

        expect(getProblems(sender, dataSection, email)).toEqual([{ kind: 'notUsed', severity: 'warning' }]);
    });

    it('is no problem when it goes to another resource', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const field = landscape.addField('email', appA);
        const email = landscape.put(appA, 'output', field);
        landscape.send(email, landscape.put(appB, 'input', field), landscape.connect(appA, appB));

        expect(getProblems(appA, 'output', email)).toEqual([]);
    });

    it('is no problem when an endpoint of the application uses it', () => {
        const appA = landscape.addResource('application', 'App A');
        const dashboard = landscape.addResource('endpoint', 'Dashboard', appA);
        const field = landscape.addField('email', appA);
        const email = landscape.put(appA, 'output', field);
        landscape.send(email, landscape.put(dashboard, 'uses', field));

        expect(getProblems(appA, 'output', email)).toEqual([]);
    });

    it('is a warning when it only came from the input of the application itself', () => {
        const appA = landscape.addResource('application', 'App A');
        const field = landscape.addField('email', appA);
        const email = landscape.put(appA, 'output', field);
        landscape.send(landscape.put(appA, 'input', field), email);

        expect(getProblems(appA, 'output', email)).toEqual([{ kind: 'notUsed', severity: 'warning' }]);
    });

    it('is not reported where information is not only there to be sent', () => {
        const appA = landscape.addResource('application', 'App A');
        const database = landscape.addResource('database', 'Database');
        const table = landscape.addResource('table', 'Customers', database);

        expect(getProblems(appA, 'input', landscape.put(appA, 'input', landscape.addField('email', appA)))).toEqual([]);
        expect(getProblems(table, 'contains', landscape.put(table, 'contains', landscape.addField('email', table)))).toEqual([]);
    });

    it('is no problem for an object when something in it is used', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const name = landscape.addField('name', appA);
        const form = landscape.addObject('Form', [name], appA);
        const formEntry = landscape.put(appA, 'output', form);
        const nameEntry = landscape.put(appA, 'output', name, formEntry);
        landscape.send(nameEntry, landscape.put(appB, 'input', name), landscape.connect(appA, appB));

        expect(getProblems(appA, 'output', formEntry)).toEqual([]);
    });
});

describe('several problems at one place', () => {
    it('are all there: no source and nothing uses it', () => {
        const appA = landscape.addResource('application', 'App A');
        const email = landscape.put(appA, 'output', landscape.addField('email'));

        expect(getProblems(appA, 'output', email)).toEqual([
            { kind: 'noSource', severity: 'warning' },
            { kind: 'notUsed', severity: 'warning' }
        ]);
    });

    it('have the colour of the worst, which comes first', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = landscape.put(appB, 'output', landscape.addField('email', appA));

        const problems = useInformationProblemsService().getEntryProblems(appB, 'output', email);
        expect(problems.map(problem => problem.severity)).toEqual(['error', 'warning']);
        expect(getWorstSeverity(problems)).toBe('error');
        expect(getWorstSeverity([...problems].reverse())).toBe('error');
        expect(getWorstSeverity(problems.slice(1))).toBe('warning');
        expect(getWorstSeverity([])).toBeUndefined();
    });
});

describe('an object', () => {
    // App B outputs Form, with Address in it and street in that, and sends it all to App C. App B is the source of
    // everything, except of street when App A is
    function outputForm({ streetSource }: { streetSource: 'App A' | 'App B' }) {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const appC = landscape.addResource('application', 'App C');
        const street = landscape.addField('street', streetSource === 'App A' ? appA : appB);
        const address = landscape.addObject('Address', [street], appB);
        const form = landscape.addObject('Form', [address], appB);
        const putAll = (resourceId: string, dataSection: DataSection) => {
            const formEntry = landscape.put(resourceId, dataSection, form);
            const addressEntry = landscape.put(resourceId, dataSection, address, formEntry);
            return [formEntry, addressEntry, landscape.put(resourceId, dataSection, street, addressEntry)] as const;
        };
        const atB = putAll(appB, 'output');
        const atC = putAll(appC, 'input');
        const connection = landscape.connect(appB, appC);
        atB.forEach((entry, index) => landscape.send(entry, atC[index]!, connection));
        return { appB, appC, atB, atC };
    }

    it('has the problem of what is in it, two levels deep, and names the part', () => {
        const { appB, atB: [form, address, street] } = outputForm({ streetSource: 'App A' });

        const [problem, ...others] = useInformationProblemsService().getEntryProblems(appB, 'output', form);
        expect(others).toEqual([]);
        expect(problem).toMatchObject({
            kind: 'notBrought',
            severity: 'error',
            place: { resourceId: appB, dataSection: 'output', entryId: street.entryId }
        });
        expect(problem!.text).toContain('street');
        expect(getProblems(appB, 'output', address)).toEqual([{ kind: 'notBrought', severity: 'error' }]);
    });

    it('stays clean at another place, where nothing is wrong with it', () => {
        const { appC, atC: [form] } = outputForm({ streetSource: 'App A' });

        expect(getProblems(appC, 'input', form)).toEqual([]);
    });

    it('has no problem when nothing in it has one', () => {
        const { appB, atB: [form] } = outputForm({ streetSource: 'App B' });

        expect(getProblems(appB, 'output', form)).toEqual([]);
    });

    it('shows its own problems before equally severe ones in it, and an error in it before its own warning', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const name = landscape.addField('name');
        const email = landscape.addField('email', appA);
        const form = landscape.addObject('Form', [name, email]);
        const formEntry = landscape.put(appB, 'input', form);
        const nameEntry = landscape.put(appB, 'input', name, formEntry);
        const emailEntry = landscape.put(appB, 'input', email, formEntry);

        const problems = useInformationProblemsService().getEntryProblems(appB, 'input', formEntry);
        expect(problems.map(({ kind, place }) => [kind, place.entryId])).toEqual([
            ['notBrought', emailEntry.entryId],
            ['noSource', formEntry.entryId],
            ['noSource', nameEntry.entryId]
        ]);
    });
});

describe('information that is in a data section more than once', () => {
    it('is one item on the canvas, with the problems of all its entries', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const field = landscape.addField('email', appA);
        const brought = landscape.put(appB, 'input', field);
        const missing = [landscape.put(appB, 'input', field), landscape.put(appB, 'input', field)];
        landscape.send(landscape.put(appA, 'output', field), brought, landscape.connect(appA, appB));

        const [item, ...others] = useResourceStore().getInformationItems(appB, 'input');
        expect(others).toEqual([]);
        const problems = useInformationProblemsService().getItemProblems(appB, 'input', item!);
        expect(problems.map(({ kind, place }) => [kind, place.entryId])).toEqual(missing.map(entry => ['notBrought', entry.entryId]));
        // The same text is not repeated
        expect(getProblemsText(problems)).toBe(problems[0]!.text);
    });

    it('shows the problems of an object itself, wherever it is, before those of what is in it', () => {
        const appB = landscape.addResource('application', 'App B');
        const name = landscape.addField('name');
        const form = landscape.addObject('Form', [name]);
        const forms = [landscape.put(appB, 'input', form), landscape.put(appB, 'input', form)];
        const names = forms.map(entry => landscape.put(appB, 'input', name, entry));

        const [item] = useResourceStore().getInformationItems(appB, 'input');
        const problems = useInformationProblemsService().getItemProblems(appB, 'input', item!);
        expect(problems.map(problem => problem.place.entryId)).toEqual([...forms, ...names].map(entry => entry.entryId));
    });
});
