import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';
import { sendInformation } from './helpers/send';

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
        const connect = async (from: string) => {
            const connection = (await client.post('/connections/connect', { sourceId: from, targetId: appB }).expect(201)).body;
            await client.patch(`/connections/${connection.id}`, { kind: 'unknown' }).expect(200);
            return connection.id as string;
        };
        await connect(appA);
        const fromC = await connect(appC);

        const target = { resourceId: appB, dataSection: 'input' };
        const first = await sendInformation(client, { kind: 'field', informationId: email.id, source: { resourceId: appA, dataSection: 'output' }, target });
        // Linked again: the flow from App C goes into the entry that is there
        await client.post(`/resources/${appB}/information/input/fields`, {
            informationField: {
                informationFieldId: email.id,
                entryId: first.target.entryId,
                source: { resourceId: appC, dataSection: 'output' },
                connectionId: fromC
            }
        }).expect(201);
        return { appA, appB, appC, first };
    }

    async function getInput(resourceId: string) {
        const { resources } = (await client.get('/resources').expect(200)).body;
        return resources.find((resource: any) => resource.id === resourceId).information.input;
    }

    // The resources the flows into an entry come from
    async function getSendersInto(entryId: string) {
        const flows = (await client.get('/informationFlows').expect(200)).body;
        return flows.filter((flow: any) => flow.target.entryId === entryId).map((flow: any) => flow.source.resourceId);
    }

    it('has one entry that both flows go into', async () => {
        const { appA, appB, appC, first } = await sendEmailFromTwoPlaces();

        const input = await getInput(appB);
        expect(input).toHaveLength(1);
        expect((await getSendersInto(input[0].entryId)).sort()).toEqual([appA, appC].sort());
        expect(first.target.entryId).toBe(input[0].entryId);
    });

    it('keeps the entry when one of the flows is removed', async () => {
        const { appB, appC, first } = await sendEmailFromTwoPlaces();

        await client.post('/informationFlows/remove', { flowIds: [first.id] }).expect(200);

        const input = await getInput(appB);
        expect(input).toHaveLength(1);
        expect(await getSendersInto(input[0].entryId)).toEqual([appC]);
    });
});
