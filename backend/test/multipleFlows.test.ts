import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';

describe('an entry that arrives from more than one place', () => {
    let client: TestClient;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
    });

    // App A and App C both send email to App B; the second flow names App B's entry, so App B has it once
    async function sendEmailFromTwoPlaces() {
        const [view] = (await client.get('/views').expect(200)).body;
        const addApplication = async (name: string) =>
            (await client.post('/resources', { type: 'application', name, viewId: view.id }).expect(201)).body.resource.id as string;
        const appA = await addApplication('App A');
        const appB = await addApplication('App B');
        const appC = await addApplication('App C');

        await client.post(`/resources/${appA}/information/output/fields`, { informationField: { fieldName: 'email' } }).expect(201);
        const { informationFields: [email] } = (await client.get('/resources').expect(200)).body;
        await client.post(`/resources/${appC}/information/output/fields`, { informationField: { informationFieldId: email.id } }).expect(201);

        // A connection without a chosen way carries nothing yet
        for(const from of [appA, appC]) {
            const connection = (await client.post('/connections/connect', { sourceId: from, targetId: appB }).expect(201)).body;
            await client.patch(`/connections/${connection.id}`, { kind: 'unknown' }).expect(200);
        }

        const sendTo = (from: string, entryId?: string) => client.post('/informationFlows', {
            kind: 'field',
            informationId: email.id,
            source: { resourceId: from, dataSection: 'output' },
            target: { resourceId: appB, dataSection: 'input', entryId }
        }).expect(201);
        const first = (await sendTo(appA)).body;
        const second = (await sendTo(appC, first.target.entryId)).body;
        return { appA, appB, appC, first, second };
    }

    async function getInput(resourceId: string) {
        const { resources } = (await client.get('/resources').expect(200)).body;
        return resources.find((resource: any) => resource.id === resourceId).information.input;
    }

    it('has one entry that both flows go into', async () => {
        const { appA, appB, appC, first } = await sendEmailFromTwoPlaces();

        const input = await getInput(appB);
        expect(input).toHaveLength(1);
        const flows = (await client.get('/informationFlows').expect(200)).body;
        const into = flows.filter((flow: any) => flow.target.entryId === input[0].entryId);
        expect(into.map((flow: any) => flow.source.resourceId).sort()).toEqual([appA, appC].sort());
        expect(first.target.entryId).toBe(input[0].entryId);
    });

    it('keeps the entry when one of the flows is removed', async () => {
        const { appB, appC, first } = await sendEmailFromTwoPlaces();

        await client.delete(`/informationFlows/${first.id}`).expect(200);

        const input = await getInput(appB);
        expect(input).toHaveLength(1);
        const flows = (await client.get('/informationFlows').expect(200)).body;
        expect(flows.filter((flow: any) => flow.target.entryId === input[0].entryId).map((flow: any) => flow.source.resourceId)).toEqual([appC]);
    });
});
