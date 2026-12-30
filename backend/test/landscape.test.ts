import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';

describe('a small landscape', () => {
    let client: TestClient;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
    });

    it('reads back two applications, the connection between them and a field in an output', async () => {
        const [view] = (await client.get('/views').expect(200)).body;
        const addApplication = async (name: string) =>
            (await client.post('/resources', { type: 'application', name, viewId: view.id }).expect(201)).body.resource.id as string;
        const appA = await addApplication('App A');
        const appB = await addApplication('App B');

        await client.post('/connections/connect', { sourceResourceId: appA, targetResourceId: appB }).expect(201);
        await client.post(`/resources/${appA}/information/output/fields`, { informationField: { fieldName: 'email' } }).expect(201);

        const { resources, informationFields } = (await client.get('/resources').expect(200)).body;
        expect(resources.map((resource: any) => resource.name).sort()).toEqual(['App A', 'App B']);

        const connections = (await client.get('/connections').expect(200)).body;
        expect(connections).toEqual([expect.objectContaining({
            sourceResource: { id: appA, type: 'application' },
            targetResource: { id: appB, type: 'application' }
        })]);

        const [email] = informationFields;
        expect(email.fieldName).toBe('email');
        const output = resources.find((resource: any) => resource.id === appA).information.output;
        expect(output).toEqual([expect.objectContaining({ kind: 'field', informationId: email.id, parentEntryId: null })]);
    });

    it('starts every test from an empty environment', async () => {
        const { resources } = (await client.get('/resources').expect(200)).body;
        expect(resources).toEqual([]);
        expect((await client.get('/connections').expect(200)).body).toEqual([]);
    });
});
