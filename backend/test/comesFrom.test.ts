import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { logInToFreshEnvironment, TestClient } from './helpers/login';
import { sendInformation } from './helpers/send';

describe('information that comes from somewhere it is not yet', () => {
    let client: TestClient;
    let viewId: string;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
        viewId = (await client.get('/views').expect(200)).body[0].id;
    });

    async function addResource(type: string, name: string, parentId?: string) {
        return (await client.post('/resources', { type, name, viewId, parentId }).expect(201)).body.resource.id as string;
    }

    async function connect(sourceResourceId: string, targetResourceId: string) {
        const connection = (await client.post('/connections/connect', { sourceResourceId, targetResourceId }).expect(201)).body;
        await client.patch(`/connections/${connection.id}`, { kind: 'unknown' }).expect(200);
        return connection.id as string;
    }

    async function addField(resourceId: string, dataSection: string, fieldName: string) {
        await client.post(`/resources/${resourceId}/information/${dataSection}/fields`, { informationField: { fieldName } }).expect(201);
        const { resources, informationFields } = (await client.get('/resources').expect(200)).body;
        const field = informationFields.find((candidate: any) => candidate.fieldName === fieldName);
        const entry = getResource(resources, resourceId).information[dataSection].find((candidate: any) => candidate.informationId === field.id);
        return { fieldId: field.id as string, entryId: entry.entryId as string };
    }

    async function addEntry(resourceId: string, dataSection: string, kind: 'field' | 'object', name: string, parentEntryId?: string) {
        const body = kind === 'field'
            ? { informationField: { fieldName: name, parentEntryId } }
            : { informationObject: { objectName: name, parentEntryId } };
        await client.post(`/resources/${resourceId}/information/${dataSection}/${kind}s`, body).expect(201);
        const { resources, informationFields, informationObjects } = (await client.get('/resources').expect(200)).body;
        const information = (kind === 'field' ? informationFields : informationObjects)
            .find((candidate: any) => (candidate.fieldName ?? candidate.objectName) === name);
        const entry = getResource(resources, resourceId).information[dataSection]
            .find((candidate: any) => candidate.informationId === information.id);
        return { informationId: information.id as string, entryId: entry.entryId as string };
    }

    function getResource(resources: any[], resourceId: string) {
        return resources.find((resource: any) => resource.id === resourceId);
    }

    async function getDataSection(resourceId: string, dataSection: string) {
        const { resources } = (await client.get('/resources').expect(200)).body;
        return getResource(resources, resourceId).information[dataSection] as any[];
    }

    async function getFlows() {
        return (await client.get('/informationFlows').expect(200)).body as any[];
    }

    function comesFrom(targetInformationSection: object, sourceInformationSection: object, connectionId?: string) {
        return client.post('/informationFlows/comesFrom', { targetInformationSection, sourceInformationSection, connectionId });
    }

    it('copies the field over a connection with the same id, with a flow into the entry that was there', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const email = await addField(appB, 'input', 'email');

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        const output = await getDataSection(appA, 'output');
        expect(output).toEqual([expect.objectContaining({ kind: 'field', informationId: email.fieldId, parentEntryId: null })]);
        expect(await getDataSection(appB, 'input')).toEqual([expect.objectContaining({ entryId: email.entryId })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            kind: 'field',
            informationId: email.fieldId,
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
        const { informationFields } = (await client.get('/resources').expect(200)).body;
        expect(informationFields).toEqual([expect.objectContaining({ id: email.fieldId, source: null })]);
    });

    it('lets an output come from the input of the same application, without a connection', async () => {
        const appB = await addResource('application', 'App B');
        const email = await addField(appB, 'output', 'email');

        await comesFrom(
            { resourceId: appB, dataSection: 'output', entryId: email.entryId },
            { resourceId: appB, dataSection: 'input' }
        ).expect(201);

        const input = await getDataSection(appB, 'input');
        expect(input).toEqual([expect.objectContaining({ kind: 'field', informationId: email.fieldId })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            sourceInformationSection: { resourceId: appB, dataSection: 'input', entryId: input[0].entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'output', entryId: email.entryId },
            connectionId: null
        })]);
    });

    it('lets an endpoint come from the output of its application', async () => {
        const appA = await addResource('application', 'App A');
        const endpoint = await addResource('endpoint', 'Dashboard', appA);
        const email = await addField(endpoint, 'uses', 'email');

        await comesFrom(
            { resourceId: endpoint, dataSection: 'uses', entryId: email.entryId },
            { resourceId: appA, dataSection: 'output' }
        ).expect(201);

        const output = await getDataSection(appA, 'output');
        expect(output).toEqual([expect.objectContaining({ kind: 'field', informationId: email.fieldId })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            targetInformationSection: { resourceId: endpoint, dataSection: 'uses', entryId: email.entryId },
            connectionId: null
        })]);
    });

    it('is refused when something already brings the entry', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const appC = await addResource('application', 'App C');
        const email = await addField(appA, 'output', 'email');
        const fromA = await connect(appA, appB);
        const fromC = await connect(appC, appB);
        const sent = await sendInformation(client, {
            kind: 'field',
            informationId: email.fieldId,
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            targetInformationSection: { resourceId: appB, dataSection: 'input' },
            connectionId: fromA
        });

        const refused = await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: sent.targetInformationSection.entryId },
            { resourceId: appC, dataSection: 'output' },
            fromC
        ).expect(400);

        expect(refused.body.error).toMatch(/already brings/);
        expect(await getDataSection(appC, 'output')).toEqual([]);
        expect(await getFlows()).toHaveLength(1);
    });

    it('is refused when the roles do not let the information go that way', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const email = await addField(appB, 'input', 'email');

        const refused = await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            { resourceId: appA, dataSection: 'input' },
            connectionId
        ).expect(400);

        expect(refused.body.error).toMatch(/cannot go from the input of App A/);
        expect(await getDataSection(appA, 'input')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    it('is refused when the connection does not go from the sender to the entry', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appB, appA);
        const email = await addField(appB, 'input', 'email');

        const refused = await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(400);

        expect(refused.body.error).toMatch(/does not go from the source to the target/);
        expect(await getDataSection(appA, 'output')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    it('puts a part of an object that already comes from the sender in the object there, with a flow inside the one of the object', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const sentForm = await addEntry(appA, 'output', 'object', 'Form');
        const formFlow = await sendInformation(client, {
            kind: 'object',
            informationId: sentForm.informationId,
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            targetInformationSection: { resourceId: appB, dataSection: 'input' },
            connectionId
        });
        const phone = await addEntry(appB, 'input', 'field', 'phone', formFlow.targetInformationSection.entryId);

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: phone.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        const output = await getDataSection(appA, 'output');
        const sentPhone = output.find((entry: any) => entry.informationId === phone.informationId);
        expect(output).toHaveLength(2);
        expect(sentPhone).toMatchObject({ kind: 'field', parentEntryId: sentForm.entryId });
        expect(await getFlows()).toContainEqual(expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: sentPhone.entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: phone.entryId },
            connectionId
        }));
        await client.post('/informationFlows/remove', { flowIds: [formFlow.id] }).expect(200);
        expect(await getFlows()).toEqual([]);
    });

    it('copies an object with everything in it, also further down, with a flow into each entry that was there', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const form = await addEntry(appB, 'input', 'object', 'Form');
        const email = await addEntry(appB, 'input', 'field', 'email', form.entryId);
        const address = await addEntry(appB, 'input', 'object', 'Address', form.entryId);
        const street = await addEntry(appB, 'input', 'field', 'street', address.entryId);

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: form.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        const output = await getDataSection(appA, 'output');
        const copyOf = (informationId: string) => output.find((entry: any) => entry.informationId === informationId);
        expect(output).toHaveLength(4);
        expect(copyOf(form.informationId)).toMatchObject({ kind: 'object', parentEntryId: null });
        expect(copyOf(email.informationId)).toMatchObject({ kind: 'field', parentEntryId: copyOf(form.informationId).entryId });
        expect(copyOf(address.informationId)).toMatchObject({ kind: 'object', parentEntryId: copyOf(form.informationId).entryId });
        expect(copyOf(street.informationId)).toMatchObject({ kind: 'field', parentEntryId: copyOf(address.informationId).entryId });
        expect(await getDataSection(appB, 'input')).toHaveLength(4);

        const flows = await getFlows();
        expect(flows).toHaveLength(4);
        for(const { informationId, entryId } of [form, email, address, street]) {
            expect(flows).toContainEqual(expect.objectContaining({
                informationId,
                sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: copyOf(informationId).entryId },
                targetInformationSection: { resourceId: appB, dataSection: 'input', entryId },
                connectionId
            }));
        }
        const formFlow = flows.find((flow: any) => flow.targetInformationSection.entryId === form.entryId);
        await client.post('/informationFlows/remove', { flowIds: [formFlow.id] }).expect(200);
        expect(await getFlows()).toEqual([]);
    });

    it('brings along a part that already arrives from somewhere else, with a second flow into its entry', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const appC = await addResource('application', 'App C');
        const fromA = await connect(appA, appB);
        const fromC = await connect(appC, appB);
        const form = await addEntry(appB, 'input', 'object', 'Form');
        const sentEmail = await addEntry(appC, 'output', 'field', 'email');
        const emailFlow = await sendInformation(client, {
            kind: 'field',
            informationId: sentEmail.informationId,
            sourceInformationSection: { resourceId: appC, dataSection: 'output' },
            targetInformationSection: { resourceId: appB, dataSection: 'input', parentEntryId: form.entryId },
            connectionId: fromC
        });

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: form.entryId },
            { resourceId: appA, dataSection: 'output' },
            fromA
        ).expect(201);

        const output = await getDataSection(appA, 'output');
        const copiedForm = output.find((entry: any) => entry.informationId === form.informationId);
        const copiedEmail = output.find((entry: any) => entry.informationId === sentEmail.informationId);
        expect(copiedEmail).toMatchObject({ kind: 'field', parentEntryId: copiedForm.entryId });
        expect(await getDataSection(appB, 'input')).toHaveLength(2);
        const intoEmail = (await getFlows()).filter((flow: any) => flow.targetInformationSection.entryId === emailFlow.targetInformationSection.entryId);
        expect(intoEmail).toHaveLength(2);
        expect(intoEmail).toContainEqual(expect.objectContaining({ sourceInformationSection: emailFlow.sourceInformationSection, connectionId: fromC }));
        expect(intoEmail).toContainEqual(expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: copiedEmail.entryId },
            connectionId: fromA
        }));
    });

    it('sends a part on its own when nothing brings the object it is in', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const form = await addEntry(appB, 'input', 'object', 'Form');
        const email = await addEntry(appB, 'input', 'field', 'email', form.entryId);

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        const output = await getDataSection(appA, 'output');
        expect(output).toEqual([expect.objectContaining({ kind: 'field', informationId: email.informationId, parentEntryId: null })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
    });

    async function connectThroughApi(sourceResourceId: string, targetResourceId: string) {
        const api = (await client.post('/apis', { url: '/orders', ownerId: sourceResourceId }).expect(201)).body;
        const connection = (await client.post('/connections/connect', { sourceResourceId, targetResourceId }).expect(201)).body;
        await client.patch(`/connections/${connection.id}`, { kind: 'api', apiId: api.id }).expect(200);
        return { apiId: api.id as string, connectionId: connection.id as string };
    }

    async function getApiInformation(apiId: string) {
        const apis = (await client.get('/apis').expect(200)).body;
        return apis.find((api: any) => api.id === apiId).information as any[];
    }

    it('adds a field to the api it comes through', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const { apiId, connectionId } = await connectThroughApi(appA, appB);
        const email = await addField(appB, 'input', 'email');

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        expect(await getApiInformation(apiId)).toEqual([expect.objectContaining({ kind: 'field', informationId: email.fieldId, parentEntryId: null })]);
        const output = await getDataSection(appA, 'output');
        expect(await getFlows()).toEqual([expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
    });

    it('adds an object to the api it comes through, with everything in it', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const { apiId, connectionId } = await connectThroughApi(appA, appB);
        const form = await addEntry(appB, 'input', 'object', 'Form');
        const email = await addEntry(appB, 'input', 'field', 'email', form.entryId);
        const address = await addEntry(appB, 'input', 'object', 'Address', form.entryId);
        const street = await addEntry(appB, 'input', 'field', 'street', address.entryId);

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: form.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        const carried = await getApiInformation(apiId);
        const carriedOf = (informationId: string) => carried.find((entry: any) => entry.informationId === informationId);
        expect(carried).toHaveLength(4);
        expect(carriedOf(form.informationId)).toMatchObject({ kind: 'object', parentEntryId: null });
        expect(carriedOf(email.informationId)).toMatchObject({ kind: 'field', parentEntryId: carriedOf(form.informationId).entryId });
        expect(carriedOf(address.informationId)).toMatchObject({ kind: 'object', parentEntryId: carriedOf(form.informationId).entryId });
        expect(carriedOf(street.informationId)).toMatchObject({ kind: 'field', parentEntryId: carriedOf(address.informationId).entryId });
        const flows = await getFlows();
        expect(flows).toHaveLength(4);
        expect(flows.every((flow: any) => flow.connectionId === connectionId)).toBe(true);
    });

    it('adds a part to the object in the api when the object already comes through it', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const { apiId, connectionId } = await connectThroughApi(appA, appB);
        const sentForm = await addEntry(appA, 'output', 'object', 'Form');
        await client.post(`/apis/${apiId}/information`, { kind: 'object', informationId: sentForm.informationId }).expect(201);
        const formFlow = await sendInformation(client, {
            kind: 'object',
            informationId: sentForm.informationId,
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            targetInformationSection: { resourceId: appB, dataSection: 'input' },
            connectionId
        });
        const phone = await addEntry(appB, 'input', 'field', 'phone', formFlow.targetInformationSection.entryId);

        await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: phone.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(201);

        const carried = await getApiInformation(apiId);
        const carriedForm = carried.find((entry: any) => entry.informationId === sentForm.informationId);
        expect(carried).toHaveLength(2);
        expect(carried).toContainEqual(expect.objectContaining({ kind: 'field', informationId: phone.informationId, parentEntryId: carriedForm.entryId }));
        const sentPhone = (await getDataSection(appA, 'output')).find((entry: any) => entry.informationId === phone.informationId);
        expect(sentPhone).toMatchObject({ parentEntryId: sentForm.entryId });
        expect(await getFlows()).toContainEqual(expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: sentPhone.entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: phone.entryId },
            connectionId
        }));
    });

    it('links an entry again through an api that does not carry it yet, and adds it to the api', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const { apiId, connectionId } = await connectThroughApi(appA, appB);
        const sentEmail = await addEntry(appA, 'output', 'field', 'email');
        await client.post(`/resources/${appB}/information/input/fields`, { informationField: { informationFieldId: sentEmail.informationId } }).expect(201);
        const [email] = await getDataSection(appB, 'input');

        await client.post(`/resources/${appB}/information/input/fields`, { informationField: {
            informationFieldId: sentEmail.informationId,
            entryId: email.entryId,
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: sentEmail.entryId },
            connectionId
        } }).expect(201);

        expect(await getApiInformation(apiId)).toEqual([expect.objectContaining({ kind: 'field', informationId: sentEmail.informationId, parentEntryId: null })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: sentEmail.entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
    });

    async function connectUndecided(sourceResourceId: string, targetResourceId: string) {
        const connection = (await client.post('/connections/connect', { sourceResourceId, targetResourceId }).expect(201)).body;
        expect(connection.kind).toBe('undecided');
        return connection.id as string;
    }

    async function getConnection(connectionId: string) {
        const connections = (await client.get('/connections').expect(200)).body as any[];
        return connections.find((connection: any) => connection.id === connectionId);
    }

    it('fills an undecided connection with the chosen api, and adds what is copied to the api', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
        const connectionId = await connectUndecided(appA, appB);
        const email = await addField(appB, 'input', 'email');

        await client.post('/informationFlows/comesFrom', {
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            connectionId,
            chosenKind: { kind: 'api', apiId: api.id }
        }).expect(201);

        expect(await getConnection(connectionId)).toMatchObject({ kind: 'api', apiId: api.id });
        expect(await getApiInformation(api.id)).toEqual([expect.objectContaining({ kind: 'field', informationId: email.fieldId, parentEntryId: null })]);
        const output = await getDataSection(appA, 'output');
        expect(await getFlows()).toEqual([expect.objectContaining({
            sourceInformationSection: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
    });

    it('makes an undecided connection unknown, also when the sender has apis', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
        const connectionId = await connectUndecided(appA, appB);
        const email = await addField(appB, 'input', 'email');

        await client.post('/informationFlows/comesFrom', {
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            connectionId,
            chosenKind: { kind: 'unknown' }
        }).expect(201);

        expect(await getConnection(connectionId)).toMatchObject({ kind: 'unknown' });
        expect(await getApiInformation(api.id)).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual([expect.objectContaining({ kind: 'field', informationId: email.fieldId })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
    });

    it('refuses a kind for a connection that already has one', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const { connectionId } = await connectThroughApi(appA, appB);
        const email = await addField(appB, 'input', 'email');

        const refused = await client.post('/informationFlows/comesFrom', {
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            connectionId,
            chosenKind: { kind: 'unknown' }
        }).expect(400);

        expect(refused.body.error).toMatch(/already chosen/);
        expect(await getConnection(connectionId)).toMatchObject({ kind: 'api' });
        expect(await getDataSection(appA, 'output')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    it('refuses a kind when it does not come through a connection', async () => {
        const appB = await addResource('application', 'App B');
        const email = await addField(appB, 'output', 'email');

        const refused = await client.post('/informationFlows/comesFrom', {
            targetInformationSection: { resourceId: appB, dataSection: 'output', entryId: email.entryId },
            sourceInformationSection: { resourceId: appB, dataSection: 'input' },
            chosenKind: { kind: 'unknown' }
        }).expect(400);

        expect(refused.body.error).toMatch(/only chosen for a connection/);
        expect(await getDataSection(appB, 'input')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    it('refuses an api of another application as the kind, and leaves the connection undecided', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const apiOfB = (await client.post('/apis', { url: '/customers', ownerId: appB }).expect(201)).body;
        const connectionId = await connectUndecided(appA, appB);
        const email = await addField(appB, 'input', 'email');

        const refused = await client.post('/informationFlows/comesFrom', {
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            sourceInformationSection: { resourceId: appA, dataSection: 'output' },
            connectionId,
            chosenKind: { kind: 'api', apiId: apiOfB.id }
        }).expect(400);

        expect(refused.body.error).toMatch(/belongs to its source/);
        expect(await getConnection(connectionId)).toMatchObject({ kind: 'undecided' });
        expect(await getDataSection(appA, 'output')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    it('leaves the connection undecided when the information cannot come from there', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connectUndecided(appA, appB);
        const email = await addField(appB, 'input', 'email');

        await client.post('/informationFlows/comesFrom', {
            targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            sourceInformationSection: { resourceId: appA, dataSection: 'input' },
            connectionId,
            chosenKind: { kind: 'unknown' }
        }).expect(400);

        expect(await getConnection(connectionId)).toMatchObject({ kind: 'undecided' });
        expect(await getDataSection(appA, 'input')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    it('is refused for an object from a data section that only holds fields', async () => {
        const database = await addResource('database', 'Database');
        const table = await addResource('table', 'Customers', database);
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(database, appB);
        const form = await addEntry(appB, 'input', 'object', 'Form');
        await addEntry(appB, 'input', 'field', 'email', form.entryId);

        const refused = await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: form.entryId },
            { resourceId: table, dataSection: 'contains' },
            connectionId
        ).expect(400);

        expect(refused.body.error).toMatch(/only holds fields/);
        expect(await getDataSection(table, 'contains')).toEqual([]);
        expect(await getFlows()).toEqual([]);
    });

    describe('when it fails half way', () => {
        // Nearly everything is checked before the first change, so only the database can make it fail half way
        async function refuseFlowOf(informationId: string) {
            await mongoose.connection.db!.command({
                collMod: 'informationflows',
                validator: { informationId: { $ne: new mongoose.Types.ObjectId(informationId) } }
            });
        }

        afterEach(async () => {
            await mongoose.connection.db!.command({ collMod: 'informationflows', validator: {} });
        });

        async function readEverything() {
            const read = async (path: string) => (await client.get(path).expect(200)).body;
            return {
                resources: await read('/resources'),
                flows: await read('/informationFlows'),
                connections: await read('/connections'),
                apis: await read('/apis')
            };
        }

        it('leaves an undecided connection undecided, and everything else as it was', async () => {
            const appA = await addResource('application', 'App A');
            const appB = await addResource('application', 'App B');
            const connectionId = await connectUndecided(appA, appB);
            const form = await addEntry(appB, 'input', 'object', 'Form');
            const email = await addEntry(appB, 'input', 'field', 'email', form.entryId);
            const before = await readEverything();
            await refuseFlowOf(email.informationId);

            await client.post('/informationFlows/comesFrom', {
                targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: form.entryId },
                sourceInformationSection: { resourceId: appA, dataSection: 'output' },
                connectionId,
                chosenKind: { kind: 'unknown' }
            }).expect(400);

            expect(await getConnection(connectionId)).toMatchObject({ kind: 'undecided' });
            expect(await readEverything()).toEqual(before);
        });

        it('leaves the api with what it carried before', async () => {
            const appA = await addResource('application', 'App A');
            const appB = await addResource('application', 'App B');
            const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
            const order = await addField(appA, 'output', 'order');
            await client.post(`/apis/${api.id}/information`, { kind: 'field', informationId: order.fieldId }).expect(201);
            const connectionId = await connectUndecided(appA, appB);
            const form = await addEntry(appB, 'input', 'object', 'Form');
            const email = await addEntry(appB, 'input', 'field', 'email', form.entryId);
            const before = await readEverything();
            await refuseFlowOf(email.informationId);

            await client.post('/informationFlows/comesFrom', {
                targetInformationSection: { resourceId: appB, dataSection: 'input', entryId: form.entryId },
                sourceInformationSection: { resourceId: appA, dataSection: 'output' },
                connectionId,
                chosenKind: { kind: 'api', apiId: api.id }
            }).expect(400);

            expect(await getApiInformation(api.id)).toEqual([expect.objectContaining({ informationId: order.fieldId })]);
            expect(await readEverything()).toEqual(before);
        });
    });

    it('happens once when it is asked twice at the same time', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const email = await addField(appB, 'input', 'email');
        const ask = () => comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        );

        const answers = await Promise.all([ask(), ask()]);

        expect(answers.map((answer) => answer.status).sort()).toEqual([201, 400]);
        expect(await getDataSection(appA, 'output')).toHaveLength(1);
        expect(await getFlows()).toHaveLength(1);
    });
});
