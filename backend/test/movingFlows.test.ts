import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';
import { sendInformation } from './helpers/send';

// Two resources with more than one connection: information is moved from the one connection to the other
describe('moving information to another connection', () => {
    let client: TestClient;
    let appA: string;
    let appB: string;
    let byHand: string;
    let unknown: string;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
        const viewId = (await client.get('/views').expect(200)).body[0].id;
        const addApplication = async (name: string) =>
            (await client.post('/resources', { type: 'application', name, viewId }).expect(201)).body.resource.id as string;
        appA = await addApplication('App A');
        appB = await addApplication('App B');
        byHand = await addWay('manual');
        unknown = await addWay('unknown');
    });

    // From App A to App B
    async function addWay(kind: string, apiId?: string) {
        return (await client.post('/connections', {
            kind,
            apiId,
            source: { id: appA, type: 'application' },
            target: { id: appB, type: 'application' }
        }).expect(201)).body.id as string;
    }

    // New information in the output of App A, loose or in the entry of an object
    async function addOutput(kind: 'field' | 'object', name: string, parentEntryId?: string) {
        const body = kind === 'field'
            ? { informationField: { fieldName: name, parentEntryId } }
            : { informationObject: { objectName: name, parentEntryId } };
        await client.post(`/resources/${appA}/information/output/${kind}s`, body).expect(201);
        const { resources, informationFields, informationObjects } = (await client.get('/resources').expect(200)).body;
        const information = [...informationFields, ...informationObjects].find((candidate: any) => (candidate.fieldName ?? candidate.objectName) === name);
        const entry = resources.find((resource: any) => resource.id === appA).information.output.find((candidate: any) => candidate.informationId === information.id);
        return { kind, informationId: information.id as string, entryId: entry.entryId as string };
    }

    // The object Form with email, and with the object Address with street
    async function addForm() {
        const form = await addOutput('object', 'Form');
        const email = await addOutput('field', 'email', form.entryId);
        const address = await addOutput('object', 'Address', form.entryId);
        const street = await addOutput('field', 'street', address.entryId);
        return { form, email, address, street };
    }

    type Sent = { kind: string, informationId: string, entryId: string };

    // From the output of App A to the input of App B
    async function send({ kind, informationId, entryId }: Sent, connectionId: string) {
        return await sendInformation(client, {
            kind,
            informationId,
            source: { resourceId: appA, dataSection: 'output', entryId },
            target: { resourceId: appB, dataSection: 'input' },
            connectionId
        });
    }

    async function addApi(...carried: Sent[]) {
        const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
        for(const { kind, informationId } of carried) await client.post(`/apis/${api.id}/information`, { kind, informationId }).expect(201);
        return api.id as string;
    }

    function move(flowId: string, connectionId: string) {
        return client.patch(`/informationFlows/${flowId}`, { connectionId });
    }

    async function getFlows() {
        return (await client.get('/informationFlows').expect(200)).body as any[];
    }

    // Everything a move could change
    async function getStored() {
        return {
            resources: (await client.get('/resources').expect(200)).body,
            connections: (await client.get('/connections').expect(200)).body,
            apis: (await client.get('/apis').expect(200)).body,
            flows: await getFlows()
        };
    }

    async function expectRefused(flowId: string, connectionId: string, reason: RegExp) {
        const before = await getStored();
        const refused = await move(flowId, connectionId).expect(400);
        expect(refused.body.error).toMatch(reason);
        expect(await getStored()).toEqual(before);
    }

    it('moves an object with the flows of everything in it, and nothing else', async () => {
        const { form } = await addForm();
        const formFlow = await send(form, byHand);
        const phoneFlow = await send(await addOutput('field', 'phone'), byHand);
        const before = await getStored();
        expect(before.flows).toHaveLength(5);

        await move(formFlow.id, unknown).expect(200);

        expect(await getStored()).toEqual({
            ...before,
            flows: before.flows.map((flow) => flow.id === phoneFlow.id ? flow : { ...flow, connectionId: unknown })
        });
    });

    it('moves an object in which the same entry arrives twice', async () => {
        const { form, email } = await addForm();
        const emailFlow = await send(email, byHand);
        const formFlow = await send(form, byHand);
        // The loose email of App B goes in its Form, that already has the email that came along
        await client.patch(`/resources/${appB}/information/input/${emailFlow.target.entryId}`, { parentEntryId: formFlow.target.entryId }).expect(200);

        await move(formFlow.id, unknown).expect(200);

        const flows = await getFlows();
        expect(flows).toHaveLength(5);
        expect(flows.every((flow) => flow.connectionId === unknown)).toBe(true);
    });

    it('goes through an api that carries everything in the object', async () => {
        const { form } = await addForm();
        const formFlow = await send(form, byHand);
        const throughApi = await addWay('api', await addApi(form));

        await move(formFlow.id, throughApi).expect(200);

        expect((await getFlows()).map((flow) => flow.connectionId)).toEqual([throughApi, throughApi, throughApi, throughApi]);
    });

    it('changes nothing when it already goes through that connection', async () => {
        const { form } = await addForm();
        const formFlow = await send(form, byHand);
        const before = await getStored();

        await move(formFlow.id, byHand).expect(200);

        expect(await getStored()).toEqual(before);
    });

    it('is refused when the api does not carry it, without adding it to the api', async () => {
        const email = await addOutput('field', 'email');
        const emailFlow = await send(email, byHand);
        const throughApi = await addWay('api', await addApi());

        await expectRefused(emailFlow.id, throughApi, /^email cannot go through this connection/);
    });

    it('is refused when the api does not carry something in the object, also further down', async () => {
        const form = await addOutput('object', 'Form');
        const address = await addOutput('object', 'Address', form.entryId);
        const apiId = await addApi(form);
        // Added afterwards, so the api does not have it
        await addOutput('field', 'street', address.entryId);
        const formFlow = await send(form, byHand);
        const throughApi = await addWay('api', apiId);

        await expectRefused(formFlow.id, throughApi, /^street cannot go through this connection/);
    });

    it('is refused when the same entry already goes there through that connection', async () => {
        const email = await addOutput('field', 'email');
        const emailFlow = await send(email, byHand);
        await send(email, unknown);

        await expectRefused(emailFlow.id, unknown, /^email already goes .* input of App B through this connection/);
    });

    it('is refused when only something in the object already goes there through that connection', async () => {
        const { form, street } = await addForm();
        const formFlow = await send(form, byHand);
        await send(street, unknown);

        await expectRefused(formFlow.id, unknown, /^street already goes .* input of App B through this connection/);
    });

    it('is refused for something that goes along in an object: they never come through different connections', async () => {
        const { form, email } = await addForm();
        await send(form, byHand);
        const emailFlow = (await getFlows()).find((flow) => flow.informationId === email.informationId);

        await expectRefused(emailFlow.id, unknown, /^email goes along in an object/);
    });
});
