import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';
import { sendInformation } from './helpers/send';

describe('what an api carries', () => {
    let client: TestClient;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
    });

    async function getInput(resourceId: string) {
        const { resources } = (await client.get('/resources').expect(200)).body;
        return resources.find((resource: any) => resource.id === resourceId).information.input;
    }

    it('keeps what was received when the api no longer carries it, without the flow', async () => {
        const [view] = (await client.get('/views').expect(200)).body;
        const addApplication = async (name: string) =>
            (await client.post('/resources', { type: 'application', name, viewId: view.id }).expect(201)).body.resource.id as string;
        const app1 = await addApplication('App 1');
        const app2 = await addApplication('App 2');

        await client.post(`/resources/${app1}/information/output/fields`, { informationField: { fieldName: 'test' } }).expect(201);
        const { informationFields: [test] } = (await client.get('/resources').expect(200)).body;

        const api = (await client.post('/apis', { url: '/orders', ownerId: app1 }).expect(201)).body;
        const carried = (await client.post(`/apis/${api.id}/information`, { kind: 'field', informationId: test.id }).expect(201)).body.information;
        const connection = (await client.post('/connections/connect', { sourceResourceId: app1, targetResourceId: app2 }).expect(201)).body;
        await client.patch(`/connections/${connection.id}`, { kind: 'api', apiId: api.id }).expect(200);
        await sendInformation(client, {
            kind: 'field',
            informationId: test.id,
            sourceInformationSection: { resourceId: app1, dataSection: 'output' },
            targetInformationSection: { resourceId: app2, dataSection: 'input' }
        });

        await client.delete(`/apis/${api.id}/information/${carried[0].entryId}`).expect(200);

        const input = await getInput(app2);
        expect(input).toEqual([expect.objectContaining({ kind: 'field', informationId: test.id })]);
        const flows = (await client.get('/informationFlows').expect(200)).body;
        expect(flows.filter((flow: any) => flow.targetInformationSection.entryId === input[0].entryId)).toEqual([]);
    });
});
