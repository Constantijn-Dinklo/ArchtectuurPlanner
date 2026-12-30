import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ToastMessageOptions } from 'primevue/toast';
// @ts-expect-error PrimeVue has no types for this. It is what its toast service sends every message to
import ToastEventBus from 'primevue/toasteventbus';

import api from '../src/helpers/axios';
import { useActionStore } from '../src/stores/action.store';
import { useApiStore } from '../src/stores/api.store';
import { useConnectionStore } from '../src/stores/connection.store';
import { useInformationFlowStore } from '../src/stores/information/informationFlow.store';
import { useResourceStore } from '../src/stores/resources/resource.store';
import { fakeBackend } from './helpers/backend';
import { createLandscape } from './helpers/landscape';

let messages: string[];
const showMessage = ({ summary, detail }: ToastMessageOptions) => messages.push([summary, detail].filter(Boolean).join('. '));

beforeEach(() => {
    createLandscape();
    messages = [];
    ToastEventBus.on('add', showMessage);
});

afterEach(() => ToastEventBus.off('add', showMessage));

const CHANGED = {
    resources: [{ id: 'app', type: 'application', name: 'App A', description: '', parentId: null, information: { input: [], output: [] } }],
    informationFlows: [{ id: 'flow' }],
    connections: [{ id: 'connection', sourceResource: { id: 'app' }, targetResource: { id: 'other' } }],
    apis: [{ id: 'api' }]
};

function getShownIds() {
    return [useResourceStore().resources, useInformationFlowStore().flows, useConnectionStore().connections, useApiStore().apis]
        .map(list => list.map(({ id }) => id));
}

const ALL_CHANGED = [['app'], ['flow'], ['connection'], ['api']];

const run = () => useActionStore().run(() => api.post('/something'));

describe('an action that is done', () => {
    it('shows what is stored, without a message', async () => {
        fakeBackend().stored = CHANGED;

        expect(await run()).toBe('done');

        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual([]);
    });
});

describe('an action that is refused', () => {
    it('shows the reason, and what a colleague changed in the meantime', async () => {
        fakeBackend(() => ({ status: 400, data: { error: 'App A already has it' } })).stored = CHANGED;

        expect(await run()).toBe('refused');

        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual(['App A already has it']);
    });

    it('says that nothing was changed when there is no reason', async () => {
        fakeBackend(() => ({ status: 401, data: 'Unauthorized' }));

        expect(await run()).toBe('refused');

        expect(messages).toEqual(['This was refused, nothing was changed']);
    });
});

describe('an action without an answer', () => {
    it.each([
        ['the network drops', 'no answer' as const],
        ['something between the browser and the backend gives up waiting', { status: 504 }],
        ['the request took too long', { status: 408 }]
    ])('says that it is not known whether it was saved, and shows what is stored: %s', async (_, reply) => {
        fakeBackend(() => reply).stored = CHANGED;

        expect(await run()).toBe('unknown');

        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual(['It is not known whether this was saved. The screen shows what is stored now, but that can still change']);
    });
});

describe('an action after which the screen cannot be reloaded', () => {
    it.each([
        ['done', { status: 200 }, 'This was saved'],
        ['refused', { status: 400, data: { error: 'App A already has it' } }, 'App A already has it'],
        ['unknown', 'no answer' as const, 'It is not known whether this was saved']
    ])('still says what happened, and that the screen can be out of date: %s', async (outcome, reply, message) => {
        fakeBackend(() => reply).canRead = false;

        expect(await run()).toBe(outcome);

        expect(messages).toEqual([`${message}. The screen could not be updated: reload the page to see what is stored`]);
    });
});

describe('while an action runs', () => {
    it('the app is busy until the last one is finished', async () => {
        const answers: (() => void)[] = [];
        fakeBackend(() => new Promise(resolve => answers.push(() => resolve({ status: 200 }))));
        const actionStore = useActionStore();
        expect(actionStore.isBusy).toBe(false);

        const first = run();
        const second = run();
        await expect.poll(() => answers.length).toBe(2);
        expect(actionStore.isBusy).toBe(true);

        answers[0]!();
        await first;
        expect(actionStore.isBusy).toBe(true);

        answers[1]!();
        await second;
        expect(actionStore.isBusy).toBe(false);
    });

    it('is no longer busy after a refusal', async () => {
        fakeBackend(() => ({ status: 400 }));

        await run();

        expect(useActionStore().isBusy).toBe(false);
    });
});

describe('the time limit of a request', () => {
    it('is only there for reading', async () => {
        const backend = fakeBackend();

        await api.get('/apis');
        await api.post('/apis');
        await api.patch('/apis/1');
        await api.put('/apis/1');
        await api.delete('/apis/1');

        // 0 is no limit
        expect(backend.requests.map(({ method, timeout }) => [method, timeout])).toEqual([
            ['get', 5000], ['post', 0], ['patch', 0], ['put', 0], ['delete', 0]
        ]);
    });
});

describe('"comes from"', () => {
    const request = {
        targetInformationSection: { resourceId: 'app-b', dataSection: 'input' as const, entryId: 'entry' },
        sourceInformationSection: { resourceId: 'app-a', dataSection: 'output' as const },
        connectionId: null
    };

    it('is an action: it tells what happened and shows what is stored, also after a refusal', async () => {
        const backend = fakeBackend(() => ({ status: 400, data: { error: 'App A already has it' } }));
        backend.stored = CHANGED;

        expect(await useInformationFlowStore().comeFrom(request)).toBe('refused');

        expect(backend.requests[0]).toMatchObject({ method: 'post', url: '/informationFlows/comesFrom' });
        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual(['App A already has it']);
    });
});

describe('sending what was picked', () => {
    const toSend = {
        sourceInformationSection: { resourceId: 'app-a', dataSection: 'output' as const },
        targetInformationSection: { resourceId: 'app-b', dataSection: 'input' as const },
        connectionId: 'connection',
        picks: [
            { type: 'send' as const, kind: 'field' as const, informationId: 'email', entryId: 'entry-1' },
            { type: 'send' as const, kind: 'object' as const, informationId: 'form', entryId: 'entry-2', leaveOut: ['entry-3'] },
            { type: 'linkAgain' as const, kind: 'field' as const, informationId: 'phone', entryId: 'entry-4' },
            { type: 'comesFrom' as const, kind: 'field' as const, informationId: 'age', entryId: 'entry-5' }
        ]
    };

    it.each([
        ['done', { status: 201 }, []],
        ['refused', { status: 400, data: { error: 'App A does not have email in its output' } }, ['App A does not have email in its output']],
        ['unknown', 'no answer' as const, ['It is not known whether this was saved. The screen shows what is stored now, but that can still change']]
    ])('is one action: one request for all picks, and it shows what is stored: %s', async (outcome, reply, shown) => {
        const backend = fakeBackend(() => reply);
        backend.stored = CHANGED;

        expect(await useInformationFlowStore().sendPicks(toSend)).toBe(outcome);

        const changes = backend.requests.filter(({ method }) => method !== 'get');
        expect(changes.map((request) => [request.method, request.url, JSON.parse(request.data)])).toEqual([['post', '/informationFlows/sendPicks', toSend]]);
        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual(shown);
    });
});

describe('moving information to another connection', () => {
    it.each([
        ['done', { status: 200 }, []],
        ['refused', { status: 400, data: { error: 'email cannot go through this connection' } }, ['email cannot go through this connection']]
    ])('is one action: one request, and it shows every flow as it is stored: %s', async (outcome, reply, shown) => {
        const backend = fakeBackend(() => reply);
        backend.stored = CHANGED;

        expect(await useInformationFlowStore().moveFlowToConnection('flow', 'connection')).toBe(outcome);

        const changes = backend.requests.filter(({ method }) => method !== 'get');
        expect(changes.map((request) => [request.method, request.url, JSON.parse(request.data)])).toEqual([['patch', '/informationFlows/flow', { connectionId: 'connection' }]]);
        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual(shown);
    });
});

describe('removing', () => {
    it.each([
        ['the flows of an item', () => useInformationFlowStore().removeFlows(['flow-1', 'flow-2']), '/informationFlows/remove', { flowIds: ['flow-1', 'flow-2'] }],
        ['the flows of a table or file', () => useInformationFlowStore().removeFlowsBetween('app', 'table'), '/informationFlows/removeBetween', { sourceResourceId: 'app', targetResourceId: 'table' }],
        ['one connection', () => useConnectionStore().removeOneConnection('connection'), '/connections/removeOne', { connectionId: 'connection' }],
        ['a connected resource', () => useConnectionStore().disconnect('app', 'other'), '/connections/disconnect', { sourceResourceId: 'app', targetResourceId: 'other' }]
    ])('%s is one action: one request, and it shows what is stored, also after a refusal', async (_what, remove, url, body) => {
        const backend = fakeBackend(() => ({ status: 400, data: { error: 'This is in another environment' } }));
        backend.stored = CHANGED;

        expect(await remove()).toBe('refused');

        const changes = backend.requests.filter(({ method }) => method !== 'get');
        expect(changes.map((request) => [request.method, request.url, JSON.parse(request.data)])).toEqual([['post', url, body]]);
        expect(getShownIds()).toEqual(ALL_CHANGED);
        expect(messages).toEqual(['This is in another environment']);
    });
});
