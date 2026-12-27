import { beforeEach, describe, expect, it } from 'vitest';

import { getWorstSeverity, useInformationProblemsService } from '../src/services/informationProblems.service';
import { useUIStore } from '../src/stores/canvas/ui.store';
import { createLandscape } from './helpers/landscape';

let landscape: ReturnType<typeof createLandscape>;

beforeEach(() => {
    landscape = createLandscape();
});

// The kind, severity and affected information of each problem on the arrow, in the order they are shown
function getProblems(sourceId: string, targetId: string) {
    return useInformationProblemsService().getArrowProblems(sourceId, targetId)
        .map(({ kind, severity, items }) => ({ kind, severity, items }));
}

// App A is the source of a field and sends it to App B over the connection
function sendField(name: string, appA: string, appB: string, connection: string) {
    const field = landscape.addField(name, appA);
    const received = landscape.put(appB, 'input', field);
    landscape.send(landscape.put(appA, 'output', field), received, connection);
    return received;
}

describe('an arrow with information sent through an api that does not carry it', () => {
    it('has an error, as the receiver has', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = sendField('email', appA, appB, landscape.connect(appA, appB, landscape.addApi(appA, [])));

        expect(getProblems(appA, appB)).toEqual([{ kind: 'notCarried', severity: 'error', items: ['email'] }]);
        expect(useInformationProblemsService().getEntryProblems(appB, 'input', email))
            .toMatchObject([{ kind: 'notCarried', severity: 'error' }]);
    });
});

describe('an arrow with information of which nobody knows yet how it gets there', () => {
    it('has a warning, which the information itself does not have', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const email = sendField('email', appA, appB, landscape.connectUnknown(appA, appB));

        expect(getProblems(appA, appB)).toEqual([{ kind: 'unknownWay', severity: 'warning', items: ['email'] }]);
        expect(getWorstSeverity(useInformationProblemsService().getArrowProblems(appA, appB))).toBe('warning');
        expect(useInformationProblemsService().getEntryProblems(appB, 'input', email)).toEqual([]);
    });
});

describe('an arrow with a connection that nothing goes through', () => {
    it('has a warning that names the connection, when nobody knows how it works', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        landscape.connectUnknown(appA, appB);

        expect(getProblems(appA, appB)).toEqual([{ kind: 'nothingSent', severity: 'warning', items: ['Unknown'] }]);
    });

    it('has it for any other connection as well, also next to one that is used', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        landscape.connect(appA, appB, landscape.addApi(appA, []));
        sendField('email', appA, appB, landscape.connect(appA, appB));

        expect(getProblems(appA, appB)).toMatchObject([{ kind: 'nothingSent', severity: 'warning' }]);
        expect(getProblems(appA, appB)[0]!.items).toHaveLength(1);
        expect(getProblems(appB, appA)).toEqual([]);
    });
});

describe('an arrow with an error and a warning', () => {
    it('has both, with the colour of the error, which comes first', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        sendField('phone', appA, appB, landscape.connectUnknown(appA, appB));
        sendField('email', appA, appB, landscape.connect(appA, appB, landscape.addApi(appA, [])));

        expect(getProblems(appA, appB)).toEqual([
            { kind: 'notCarried', severity: 'error', items: ['email'] },
            { kind: 'unknownWay', severity: 'warning', items: ['phone'] }
        ]);
        expect(getWorstSeverity(useInformationProblemsService().getArrowProblems(appA, appB))).toBe('error');
    });
});

describe('an arrow through an api with information that its owner no longer has', () => {
    it('has an error, on the arrow of every connection of the api and on no other', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const appC = landscape.addResource('application', 'App C');
        const appD = landscape.addResource('application', 'App D');
        const phone = landscape.addField('phone', appA);
        const phoneAtA = landscape.put(appA, 'output', phone);
        const api = landscape.addApi(appA, [phone, landscape.addField('email', appA)]);
        for (const receiver of [appB, appC]) {
            landscape.send(phoneAtA, landscape.put(receiver, 'input', phone), landscape.connect(appA, receiver, api));
        }
        landscape.send(phoneAtA, landscape.put(appD, 'input', phone), landscape.connect(appA, appD));

        const problems = [{ kind: 'notAtOwner', severity: 'error', items: ['email'] }];
        expect(getProblems(appA, appB)).toEqual(problems);
        expect(getProblems(appA, appC)).toEqual(problems);
        expect(getProblems(appA, appD)).toEqual([]);
    });

    it('names an object once, and a part with the way to it', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const name = landscape.addField('name', appA);
        const form = landscape.addObject('Form', [name], appA);
        const order = landscape.addObject('Order', [name], appA);
        landscape.put(appA, 'output', order);
        const api = landscape.addApi(appA, []);
        landscape.putInApi(api, name, landscape.putInApi(api, form));
        landscape.putInApi(api, name, landscape.putInApi(api, order));
        landscape.connect(appA, appB, api);

        const items = getProblems(appA, appB).find(problem => problem.kind === 'notAtOwner')!.items;
        expect(items).toHaveLength(2);
        expect(items[0]).toMatch(/Form$/);
        expect(items[1]).toMatch(/Order.*name/);
    });
});

describe('an arrow without problems', () => {
    it('is one through an api that also carries what nobody uses', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const phone = landscape.addField('phone', appA);
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        landscape.send(landscape.put(appA, 'output', phone), landscape.put(appB, 'input', phone),
            landscape.connect(appA, appB, landscape.addApi(appA, [phone, email])));

        expect(getProblems(appA, appB)).toEqual([]);
    });

    it('is one with information sent by hand, or through an api that carries it', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const field = landscape.addField('phone', appA);
        const connection = landscape.connect(appA, appB, landscape.addApi(appA, [field]));
        landscape.send(landscape.put(appA, 'output', field), landscape.put(appB, 'input', field), connection);
        sendField('email', appA, appB, landscape.connect(appA, appB));

        expect(getProblems(appA, appB)).toEqual([]);
    });

    it('stays without them when the arrow the other way, or to another resource, has one', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const appC = landscape.addResource('application', 'App C');
        sendField('email', appA, appB, landscape.connect(appA, appB, landscape.addApi(appA, [])));

        expect(getProblems(appB, appA)).toEqual([]);
        expect(getProblems(appA, appC)).toEqual([]);
    });
});

describe('an object on an arrow', () => {
    // App A sends Form with name in it to App B, through an api that carries only the Form, or nothing
    function sendForm(carriesForm: boolean) {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const name = landscape.addField('name', appA);
        const form = landscape.addObject('Form', [name], appA);
        const connection = landscape.connect(appA, appB, landscape.addApi(appA, carriesForm ? [form] : []));
        const formAtA = landscape.put(appA, 'output', form);
        const formAtB = landscape.put(appB, 'input', form);
        landscape.send(formAtA, formAtB, connection);
        landscape.send(landscape.put(appA, 'output', name, formAtA), landscape.put(appB, 'input', name, formAtB), connection);
        return { appA, appB };
    }

    it('is named once when the api does not carry it at all', () => {
        const { appA, appB } = sendForm(false);

        const [problem, ...others] = getProblems(appA, appB);
        expect(others).toEqual([]);
        expect(problem).toMatchObject({ kind: 'notCarried', severity: 'error' });
        expect(problem!.items).toHaveLength(1);
        expect(problem!.items[0]).toContain('Form');
    });

    it('is an error for only the part that the api leaves out, with the way to it', () => {
        const { appA, appB } = sendForm(true);

        const [problem, ...others] = getProblems(appA, appB);
        expect(others).toEqual([]);
        expect(problem).toMatchObject({ kind: 'notCarried', severity: 'error' });
        expect(problem!.items).toHaveLength(1);
        expect(problem!.items[0]).toMatch(/Form.*name/);
    });
});

describe('the information of a script', () => {
    it('counts for the arrow of its application while scripts are hidden, and for its own while they are shown', () => {
        const appA = landscape.addResource('application', 'App A');
        const script = landscape.addResource('script', 'Nightly export', appA);
        const appB = landscape.addResource('application', 'App B');
        sendField('email', script, appB, landscape.connectUnknown(script, appB));
        const problems = [{ kind: 'unknownWay', severity: 'warning', items: ['email'] }];

        useUIStore().setLevelOfDetail('application');
        expect(getProblems(appA, appB)).toEqual(problems);
        expect(getProblems(script, appB)).toEqual([]);

        useUIStore().setLevelOfDetail('detail');
        expect(getProblems(appA, appB)).toEqual([]);
        expect(getProblems(script, appB)).toEqual(problems);
    });
});
