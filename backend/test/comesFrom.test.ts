import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';

// From App B, say that a field it has (that nothing brings yet) comes from somewhere it is not yet
describe('a field that comes from somewhere it is not yet', () => {
    let client: TestClient;
    let viewId: string;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
        viewId = (await client.get('/views').expect(200)).body[0].id;
    });

    async function addResource(type: string, name: string, parentId?: string) {
        return (await client.post('/resources', { type, name, viewId, parentId }).expect(201)).body.resource.id as string;
    }

    // A connection that lets anything through
    async function connect(sourceId: string, targetId: string) {
        const connection = (await client.post('/connections/connect', { sourceId, targetId }).expect(201)).body;
        await client.patch(`/connections/${connection.id}`, { kind: 'unknown' }).expect(200);
        return connection.id as string;
    }

    // A new field that nothing brings, in a data section
    async function addField(resourceId: string, dataSection: string, fieldName: string) {
        await client.post(`/resources/${resourceId}/information/${dataSection}/fields`, { informationField: { fieldName } }).expect(201);
        const { resources, informationFields } = (await client.get('/resources').expect(200)).body;
        const field = informationFields.find((candidate: any) => candidate.fieldName === fieldName);
        const entry = getResource(resources, resourceId).information[dataSection].find((candidate: any) => candidate.informationId === field.id);
        return { fieldId: field.id as string, entryId: entry.entryId as string };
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

    function comesFrom(target: object, source: object, connectionId?: string) {
        return client.post('/informationFlows/comesFrom', { target, source, connectionId });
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
            source: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            target: { resourceId: appB, dataSection: 'input', entryId: email.entryId },
            connectionId
        })]);
        // Sources are not touched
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
            source: { resourceId: appB, dataSection: 'input', entryId: input[0].entryId },
            target: { resourceId: appB, dataSection: 'output', entryId: email.entryId },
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
            source: { resourceId: appA, dataSection: 'output', entryId: output[0].entryId },
            target: { resourceId: endpoint, dataSection: 'uses', entryId: email.entryId },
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
        const sent = (await client.post('/informationFlows', {
            kind: 'field',
            informationId: email.fieldId,
            source: { resourceId: appA, dataSection: 'output' },
            target: { resourceId: appB, dataSection: 'input' },
            connectionId: fromA
        }).expect(201)).body;

        const refused = await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: sent.target.entryId },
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

        // An input does not send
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
        // The other way around: from App B to App A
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

    // Until objects come along (#5): it would have to go in the Form that App A already sends, not loose
    it('is refused for a part of an object that already comes from the sender', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        await client.post(`/resources/${appA}/information/output/objects`, { informationObject: { objectName: 'Form' } }).expect(201);
        const { informationObjects: [form] } = (await client.get('/resources').expect(200)).body;
        const sent = (await client.post('/informationFlows', {
            kind: 'object',
            informationId: form.id,
            source: { resourceId: appA, dataSection: 'output' },
            target: { resourceId: appB, dataSection: 'input' },
            connectionId
        }).expect(201)).body;
        await client.post(`/resources/${appB}/information/input/fields`, {
            informationField: { fieldName: 'phone', parentEntryId: sent.target.entryId }
        }).expect(201);
        const phone = (await getDataSection(appB, 'input')).find((entry: any) => entry.parentEntryId === sent.target.entryId);

        const refused = await comesFrom(
            { resourceId: appB, dataSection: 'input', entryId: phone.entryId },
            { resourceId: appA, dataSection: 'output' },
            connectionId
        ).expect(400);

        expect(refused.body.error).toMatch(/object it is in already comes from there/);
        expect(await getDataSection(appA, 'output')).toHaveLength(1);
        expect(await getFlows()).toHaveLength(1);
    });
});
