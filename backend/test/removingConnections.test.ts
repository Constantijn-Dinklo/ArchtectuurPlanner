import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';
import { sendInformation } from './helpers/send';

// Removing what connects two resources, in one direction, with the flows through it. The information at both ends stays
describe('removing what connects two resources', () => {
    let client: TestClient;
    let viewId: string;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
        viewId = (await client.get('/views').expect(200)).body[0].id;
    });

    async function addResource(type: string, name: string, parentId?: string) {
        return (await client.post('/resources', { type, name, viewId, parentId }).expect(201)).body.resource.id as string;
    }

    async function addField(resourceId: string, dataSection: string, fieldName: string) {
        await client.post(`/resources/${resourceId}/information/${dataSection}/fields`, { informationField: { fieldName } }).expect(201);
        const { informationFields } = (await client.get('/resources').expect(200)).body;
        return informationFields.find((field: any) => field.fieldName === fieldName).id as string;
    }

    // An end of a flow or connection: a resource with its type and the data section it sends from or receives in
    type End = { id: string, type: string, dataSection: string };

    async function addWay(source: End, target: End, kind: string) {
        return (await client.post('/connections', {
            kind,
            source: { id: source.id, type: source.type },
            target: { id: target.id, type: target.type }
        }).expect(201)).body.id as string;
    }

    async function send(informationId: string, source: End, target: End, connectionId?: string) {
        return await sendInformation(client, {
            kind: 'field',
            informationId,
            source: { resourceId: source.id, dataSection: source.dataSection },
            target: { resourceId: target.id, dataSection: target.dataSection },
            connectionId
        });
    }

    // Everything these operations could change
    async function getStored() {
        const { resources } = (await client.get('/resources').expect(200)).body;
        const connections = (await client.get('/connections').expect(200)).body as any[];
        const flows = (await client.get('/informationFlows').expect(200)).body as any[];
        const apis = (await client.get('/apis').expect(200)).body;
        return { resources, connections, flows, apis };
    }

    // App A sends email to App B by hand and phone in an unknown way. App B sends name back by hand
    async function connectApplications() {
        const [appA, appB] = [await addResource('application', 'App A'), await addResource('application', 'App B')];
        const [fromA, toA] = [{ id: appA, type: 'application', dataSection: 'output' }, { id: appA, type: 'application', dataSection: 'input' }];
        const [fromB, toB] = [{ id: appB, type: 'application', dataSection: 'output' }, { id: appB, type: 'application', dataSection: 'input' }];
        const byHand = await addWay(fromA, toB, 'manual');
        const unknown = await addWay(fromA, toB, 'unknown');
        const back = await addWay(fromB, toA, 'manual');
        await send(await addField(appA, 'output', 'email'), fromA, toB, byHand);
        const phoneFlow = await send(await addField(appA, 'output', 'phone'), fromA, toB, unknown);
        const backFlow = await send(await addField(appB, 'output', 'name'), fromB, toA, back);
        return { appA, appB, byHand, unknown, back, phoneFlow, backFlow };
    }

    // App A writes email to the table Customers and phone to the table Orders of one database, and reads name from Customers
    async function connectDatabase() {
        const appA = await addResource('application', 'App A');
        const database = await addResource('database', 'Database');
        const customers = await addResource('table', 'Customers', database);
        const orders = await addResource('table', 'Orders', database);
        const [fromA, toA] = [{ id: appA, type: 'application', dataSection: 'output' }, { id: appA, type: 'application', dataSection: 'input' }];
        const [inCustomers, inOrders] = [customers, orders].map((id) => ({ id, type: 'table', dataSection: 'contains' })) as [End, End];
        await send(await addField(appA, 'output', 'email'), fromA, inCustomers);
        await send(await addField(appA, 'output', 'phone'), fromA, inOrders);
        const readFlow = await send(await addField(customers, 'contains', 'name'), inCustomers, toA);
        const { connections } = await getStored();
        expect(connections).toHaveLength(2);
        const writing = connections.find((connection) => connection.source.id === appA);
        const reading = connections.find((connection) => connection.target.id === appA);
        return { appA, database, writing, reading, readFlow };
    }

    describe('a way', () => {
        const removeWay = (connectionId: unknown, by = client) => by.post('/connections/removeWay', { connectionId });

        it('goes with its flows when it is one of several, and nothing else does', async () => {
            const { byHand, phoneFlow, backFlow } = await connectApplications();
            const before = await getStored();

            await removeWay(byHand).expect(200);

            expect(await getStored()).toEqual({
                ...before,
                connections: before.connections.filter(({ id }) => id !== byHand),
                flows: [phoneFlow, backFlow]
            });
        });

        it('leaves the two connected as undecided, without flows, when it was the last one', async () => {
            const { appA, appB, byHand, unknown, back, backFlow } = await connectApplications();
            const before = await getStored();

            await removeWay(byHand).expect(200);
            await removeWay(unknown).expect(200);

            const after = await getStored();
            expect(after).toEqual({ ...before, connections: expect.anything(), flows: [backFlow] });
            expect(after.connections).toHaveLength(2);
            expect(after.connections).toContainEqual(before.connections.find(({ id }) => id === back));
            expect(after.connections).toContainEqual(expect.objectContaining({
                kind: 'undecided',
                source: { id: appA, type: 'application' },
                target: { id: appB, type: 'application' }
            }));
        });

        it('is done when it is already gone', async () => {
            const { byHand } = await connectApplications();
            await removeWay(byHand).expect(200);
            const before = await getStored();

            await removeWay(byHand).expect(200);

            expect(await getStored()).toEqual(before);
        });

        it('is refused from another environment, and changes nothing', async () => {
            const { byHand } = await connectApplications();
            const before = await getStored();

            const refused = await removeWay(byHand, await client.inNewEnvironment()).expect(400);

            expect(refused.body.error).toMatch(/another environment/);
            expect(await getStored()).toEqual(before);
        });

        it('is refused for the connection to a database, and changes nothing', async () => {
            const { writing } = await connectDatabase();
            const before = await getStored();

            await removeWay(writing.id).expect(400);

            expect(await getStored()).toEqual(before);
        });

        it.each([
            ['nothing', undefined],
            ['something that is not an id', { $ne: null }]
        ])('is refused for %s, and changes nothing', async (_what, connectionId) => {
            await connectApplications();
            const before = await getStored();

            await removeWay(connectionId).expect(400);

            expect(await getStored()).toEqual(before);
        });
    });

    describe('a connected resource', () => {
        const disconnect = (sourceId: unknown, targetId: unknown, by = client) => by.post('/connections/disconnect', { sourceId, targetId });

        it('goes with all ways to it and their flows, and leaves the other direction', async () => {
            const { appA, appB, back, backFlow } = await connectApplications();
            const before = await getStored();

            await disconnect(appA, appB).expect(200);

            expect(await getStored()).toEqual({
                ...before,
                connections: before.connections.filter(({ id }) => id === back),
                flows: [backFlow]
            });
        });

        it('goes when no way was chosen yet', async () => {
            const [appA, appB] = [await addResource('application', 'App A'), await addResource('application', 'App B')];
            await client.post('/connections/connect', { sourceId: appA, targetId: appB }).expect(201);

            await disconnect(appA, appB).expect(200);

            expect((await getStored()).connections).toEqual([]);
        });

        it('goes with the flows of all tables when it is a database, and leaves what is read from it', async () => {
            const { appA, database, reading, readFlow } = await connectDatabase();
            const before = await getStored();

            await disconnect(appA, database).expect(200);

            expect(await getStored()).toEqual({ ...before, connections: [reading], flows: [readFlow] });
        });

        it('goes with the flows of its files when it is a file location', async () => {
            const appA = await addResource('application', 'App A');
            const location = await addResource('fileLocation', 'Shared drive');
            const file = await addResource('file', 'Orders', location);
            await send(
                await addField(file, 'contains', 'email'),
                { id: file, type: 'file', dataSection: 'contains' },
                { id: appA, type: 'application', dataSection: 'input' }
            );
            const before = await getStored();
            expect(before.connections).toHaveLength(1);

            await disconnect(location, appA).expect(200);

            expect(await getStored()).toEqual({ ...before, connections: [], flows: [] });
        });

        it.each([
            ['the two are no longer connected', false],
            ['the other resource is gone', true]
        ])('is done when %s', async (_when, isDeleted) => {
            const { appA, appB } = await connectApplications();
            await disconnect(appA, appB).expect(200);
            if(isDeleted) {
                await disconnect(appB, appA).expect(200);
                await client.delete(`/resources/${appB}`).expect(200);
            }
            const before = await getStored();

            await disconnect(appA, appB).expect(200);

            expect(await getStored()).toEqual(before);
        });

        it('is refused from another environment, and changes nothing', async () => {
            const { appA, appB } = await connectApplications();
            const before = await getStored();

            const refused = await disconnect(appA, appB, await client.inNewEnvironment()).expect(400);

            expect(refused.body.error).toMatch(/another environment/);
            expect(await getStored()).toEqual(before);
        });

        it.each([
            ['without the other end', undefined],
            ['when the other end is not an id', { $ne: null }]
        ])('is refused %s, and changes nothing', async (_what, targetId) => {
            const { appA } = await connectApplications();
            const before = await getStored();

            await disconnect(appA, targetId).expect(400);

            expect(await getStored()).toEqual(before);
        });
    });
});
