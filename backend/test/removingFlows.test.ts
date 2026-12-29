import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';

// Removing a flow only removes the flow: what it brought stays where it arrived, however the flow goes
describe('removing a flow', () => {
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

    async function getDataSection(resourceId: string, dataSection: string) {
        const { resources } = (await client.get('/resources').expect(200)).body;
        return resources.find((resource: any) => resource.id === resourceId).information[dataSection] as any[];
    }

    async function getFlows() {
        return (await client.get('/informationFlows').expect(200)).body as any[];
    }

    // New information in a data section, loose or in the entry of an object
    async function addNew(resourceId: string, dataSection: string, kind: 'field' | 'object', name: string, parentEntryId?: string) {
        const body = kind === 'field'
            ? { informationField: { fieldName: name, parentEntryId } }
            : { informationObject: { objectName: name, parentEntryId } };
        await client.post(`/resources/${resourceId}/information/${dataSection}/${kind}s`, body).expect(201);
        const { informationFields, informationObjects } = (await client.get('/resources').expect(200)).body;
        const information = (kind === 'field' ? informationFields : informationObjects)
            .find((candidate: any) => (candidate.fieldName ?? candidate.objectName) === name);
        const entry = (await getDataSection(resourceId, dataSection)).find((candidate) => candidate.informationId === information.id);
        return { informationId: information.id as string, entryId: entry.entryId as string };
    }

    // Sends from the output of one resource to another
    async function send(kind: 'field' | 'object', informationId: string, from: string, to: string, dataSection = 'input') {
        return (await client.post('/informationFlows', {
            kind,
            informationId,
            source: { resourceId: from, dataSection: 'output' },
            target: { resourceId: to, dataSection }
        }).expect(201)).body;
    }

    // Brings a field into a data section from another one without a connection: in the same resource, or in its parent
    async function forward(informationId: string, from: { resourceId: string, dataSection: string }, to: { resourceId: string, dataSection: string }) {
        await client.post(`/resources/${to.resourceId}/information/${to.dataSection}/fields`, {
            informationField: { informationFieldId: informationId, source: from }
        }).expect(201);
        return (await getFlows()).find((flow) => flow.target.resourceId === to.resourceId && flow.target.dataSection === to.dataSection);
    }

    // App A sends email to App B
    async function sendEmail() {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        const connectionId = await connect(appA, appB);
        const email = await addNew(appA, 'output', 'field', 'email');
        const flow = await send('field', email.informationId, appA, appB);
        return { appA, appB, connectionId, email, flow };
    }

    it('keeps a field at both ends', async () => {
        const { appA, appB, flow } = await sendEmail();
        const [output, input] = [await getDataSection(appA, 'output'), await getDataSection(appB, 'input')];
        expect(input).toHaveLength(1);

        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual(output);
        expect(await getDataSection(appB, 'input')).toEqual(input);
    });

    it('lets the entry that was kept be linked again', async () => {
        const { appA, appB, connectionId, email, flow } = await sendEmail();
        const { entryId } = flow.target;
        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        await client.post(`/resources/${appB}/information/input/fields`, {
            informationField: { informationFieldId: email.informationId, source: { resourceId: appA, dataSection: 'output' }, connectionId, entryId }
        }).expect(201);

        expect(await getDataSection(appB, 'input')).toEqual([expect.objectContaining({ entryId })]);
        expect(await getFlows()).toEqual([expect.objectContaining({ target: { resourceId: appB, dataSection: 'input', entryId } })]);
    });

    it('lets the entry that was kept come from somewhere else', async () => {
        const { appB, flow } = await sendEmail();
        const appC = await addResource('application', 'App C');
        const connectionId = await connect(appC, appB);
        const { entryId } = flow.target;
        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        await client.post('/informationFlows/comesFrom', {
            target: { resourceId: appB, dataSection: 'input', entryId },
            source: { resourceId: appC, dataSection: 'output' },
            connectionId
        }).expect(201);

        expect(await getDataSection(appB, 'input')).toEqual([expect.objectContaining({ entryId })]);
        expect(await getFlows()).toEqual([expect.objectContaining({
            source: expect.objectContaining({ resourceId: appC }),
            target: { resourceId: appB, dataSection: 'input', entryId }
        })]);
    });

    it('lets the entry that was kept be removed by hand', async () => {
        const { appB, flow } = await sendEmail();
        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        await client.delete(`/resources/${appB}/information/input/${flow.target.entryId}`).expect(200);

        expect(await getDataSection(appB, 'input')).toEqual([]);
    });

    it('removes the flows of everything in an object, and keeps the object with everything in it', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        await connect(appA, appB);
        const form = await addNew(appA, 'output', 'object', 'Form');
        const address = await addNew(appA, 'output', 'object', 'Address', form.entryId);
        await addNew(appA, 'output', 'field', 'street', address.entryId);
        const flow = await send('object', form.informationId, appA, appB);
        const [output, input] = [await getDataSection(appA, 'output'), await getDataSection(appB, 'input')];
        expect(input).toHaveLength(3);
        expect(await getFlows()).toHaveLength(3);

        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual(output);
        expect(await getDataSection(appB, 'input')).toEqual(input);
    });

    it('keeps the entries when their connection is deleted', async () => {
        const { appA, appB, connectionId } = await sendEmail();
        const [output, input] = [await getDataSection(appA, 'output'), await getDataSection(appB, 'input')];
        expect(input).toHaveLength(1);

        await client.delete(`/connections/${connectionId}`).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual(output);
        expect(await getDataSection(appB, 'input')).toEqual(input);
    });

    it('keeps the flow from the input to the output when the flow into the input is removed', async () => {
        const { appB, email, flow } = await sendEmail();
        const forwarded = await forward(email.informationId, { resourceId: appB, dataSection: 'input' }, { resourceId: appB, dataSection: 'output' });
        expect(forwarded.source.entryId).toBe(flow.target.entryId);

        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        expect(await getFlows()).toEqual([forwarded]);
        expect(await getDataSection(appB, 'output')).toEqual([expect.objectContaining({ entryId: forwarded.target.entryId })]);
    });

    it('keeps what an endpoint uses when the flow from the output of its application goes', async () => {
        const app = await addResource('application', 'App A');
        const endpoint = await addResource('endpoint', 'Dashboard', app);
        const email = await addNew(app, 'output', 'field', 'email');
        const flow = await forward(email.informationId, { resourceId: app, dataSection: 'output' }, { resourceId: endpoint, dataSection: 'uses' });

        await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(endpoint, 'uses')).toEqual([expect.objectContaining({ entryId: flow.target.entryId })]);
    });

    it('keeps the entries at both other ends when a resource in between is deleted', async () => {
        const appA = await addResource('application', 'App A');
        const script = await addResource('script', 'Convert', appA);
        const appB = await addResource('application', 'App B');
        const appC = await addResource('application', 'App C');
        await connect(appB, script);
        await connect(script, appC);
        const email = await addNew(appB, 'output', 'field', 'email');
        const received = await send('field', email.informationId, appB, script);
        await forward(email.informationId, { resourceId: script, dataSection: 'input' }, { resourceId: script, dataSection: 'output' });
        const sentOn = await send('field', email.informationId, script, appC);

        await client.delete(`/resources/${script}`).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appB, 'output')).toEqual([expect.objectContaining({ entryId: received.source.entryId })]);
        expect(await getDataSection(appC, 'input')).toEqual([expect.objectContaining({ entryId: sentOn.target.entryId })]);
    });

    it('removes the flows into and out of an entry that is removed, and keeps the entries at the other ends', async () => {
        const { appA, appB, email, flow } = await sendEmail();
        const forwarded = await forward(email.informationId, { resourceId: appB, dataSection: 'input' }, { resourceId: appB, dataSection: 'output' });

        await client.delete(`/resources/${appB}/information/input/${flow.target.entryId}`).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appB, 'input')).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual([expect.objectContaining({ entryId: flow.source.entryId })]);
        expect(await getDataSection(appB, 'output')).toEqual([expect.objectContaining({ entryId: forwarded.target.entryId })]);
    });

    it('removes an object entry with everything in it and their flows, and keeps the entries at the other ends', async () => {
        const appA = await addResource('application', 'App A');
        const appB = await addResource('application', 'App B');
        await connect(appA, appB);
        const form = await addNew(appA, 'output', 'object', 'Form');
        await addNew(appA, 'output', 'field', 'email', form.entryId);
        const flow = await send('object', form.informationId, appA, appB);
        const output = await getDataSection(appA, 'output');
        expect(await getDataSection(appB, 'input')).toHaveLength(2);

        await client.delete(`/resources/${appB}/information/input/${flow.target.entryId}`).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appB, 'input')).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual(output);
    });

    it('keeps the entry at the other end when the resource the sender is in is deleted', async () => {
        const appA = await addResource('application', 'App A');
        const script = await addResource('script', 'Export', appA);
        const appB = await addResource('application', 'App B');
        await connect(script, appB);
        const email = await addNew(script, 'output', 'field', 'email');
        const flow = await send('field', email.informationId, script, appB);

        await client.delete(`/resources/${appA}`).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appB, 'input')).toEqual([expect.objectContaining({ entryId: flow.target.entryId })]);
    });

    describe('to an external element', () => {
        // A script of App A sends email to a supplier
        async function sendEmailToSupplier() {
            const appA = await addResource('application', 'App A');
            const script = await addResource('script', 'Export', appA);
            const supplier = await addResource('external', 'Supplier');
            const connectionId = await connect(script, supplier);
            const email = await addNew(script, 'output', 'field', 'email');
            const flow = await send('field', email.informationId, script, supplier, 'receives');
            return { script, supplier, email, flow, connectionId };
        }
        type Sent = Awaited<ReturnType<typeof sendEmailToSupplier>>;

        it.each<[string, (sent: Sent) => ReturnType<TestClient['delete']>]>([
            ['the flow is removed by hand', ({ flow }) => client.post('/informationFlows/remove', { flowIds: [flow.id] })],
            ['the connection is deleted', ({ connectionId }) => client.delete(`/connections/${connectionId}`)],
            ['the sender no longer has it', ({ script, email }) => client.delete(`/resources/${script}/information/output/${email.entryId}`)],
            ['the sender is deleted', ({ script }) => client.delete(`/resources/${script}`)]
        ])('keeps what it receives when %s', async (_cause, remove) => {
            const sent = await sendEmailToSupplier();
            const received = await getDataSection(sent.supplier, 'receives');
            expect(received).toHaveLength(1);

            await remove(sent).expect(200);

            expect(await getFlows()).toEqual([]);
            expect(await getDataSection(sent.supplier, 'receives')).toEqual(received);
        });

        it('keeps what it receives when the api no longer carries it', async () => {
            const appA = await addResource('application', 'App A');
            const supplier = await addResource('external', 'Supplier');
            const email = await addNew(appA, 'output', 'field', 'email');
            const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
            const carried = (await client.post(`/apis/${api.id}/information`, { kind: 'field', informationId: email.informationId }).expect(201)).body.information;
            const connection = (await client.post('/connections/connect', { sourceId: appA, targetId: supplier }).expect(201)).body;
            await client.patch(`/connections/${connection.id}`, { kind: 'api', apiId: api.id }).expect(200);
            const flow = await send('field', email.informationId, appA, supplier, 'receives');

            await client.delete(`/apis/${api.id}/information/${carried[0].entryId}`).expect(200);

            expect(await getFlows()).toEqual([]);
            expect(await getDataSection(supplier, 'receives')).toEqual([expect.objectContaining({ entryId: flow.target.entryId })]);
        });

        it('lets what it kept be linked again', async () => {
            const { script, supplier, email, flow, connectionId } = await sendEmailToSupplier();
            const { entryId } = flow.target;
            await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

            await client.post(`/resources/${supplier}/information/receives/fields`, {
                informationField: { informationFieldId: email.informationId, source: { resourceId: script, dataSection: 'output' }, connectionId, entryId }
            }).expect(201);

            expect(await getDataSection(supplier, 'receives')).toEqual([expect.objectContaining({ entryId })]);
            expect(await getFlows()).toEqual([expect.objectContaining({ target: { resourceId: supplier, dataSection: 'receives', entryId } })]);
        });

        it.each([
            ['while a flow still brings it', true],
            ['when nothing brings it any more', false]
        ])('lets what it receives be removed by hand %s', async (_when, isBrought) => {
            const { script, supplier, flow } = await sendEmailToSupplier();
            const output = await getDataSection(script, 'output');
            if (!isBrought) await client.post('/informationFlows/remove', { flowIds: [flow.id] }).expect(200);

            await client.delete(`/resources/${supplier}/information/receives/${flow.target.entryId}`).expect(200);

            expect(await getFlows()).toEqual([]);
            expect(await getDataSection(supplier, 'receives')).toEqual([]);
            expect(await getDataSection(script, 'output')).toEqual(output);
        });

        // App A sends Form, with email and phone in it, to a supplier
        async function sendFormToSupplier() {
            const appA = await addResource('application', 'App A');
            const supplier = await addResource('external', 'Supplier');
            await connect(appA, supplier);
            const form = await addNew(appA, 'output', 'object', 'Form');
            const email = await addNew(appA, 'output', 'field', 'email', form.entryId);
            const phone = await addNew(appA, 'output', 'field', 'phone', form.entryId);
            await send('object', form.informationId, appA, supplier, 'receives');
            const received = await getDataSection(supplier, 'receives');
            expect(received).toHaveLength(3);
            const getReceived = (informationId: string) => received.find((entry) => entry.informationId === informationId);
            return { appA, supplier, form: getReceived(form.informationId), email: getReceived(email.informationId), phone: getReceived(phone.informationId) };
        }

        it('lets an object it receives be removed by hand, with everything in it and the flows', async () => {
            const { appA, supplier, form } = await sendFormToSupplier();
            const output = await getDataSection(appA, 'output');

            await client.delete(`/resources/${supplier}/information/receives/${form.entryId}`).expect(200);

            expect(await getFlows()).toEqual([]);
            expect(await getDataSection(supplier, 'receives')).toEqual([]);
            expect(await getDataSection(appA, 'output')).toEqual(output);
        });

        it('keeps the rest of an object it receives when one field in it is removed by hand', async () => {
            const { appA, supplier, form, email, phone } = await sendFormToSupplier();
            const output = await getDataSection(appA, 'output');

            await client.delete(`/resources/${supplier}/information/receives/${email.entryId}`).expect(200);

            expect(await getDataSection(supplier, 'receives')).toEqual([form, phone]);
            expect((await getFlows()).map((flow) => flow.target.entryId).sort()).toEqual([form.entryId, phone.entryId].sort());
            expect(await getDataSection(appA, 'output')).toEqual(output);
        });

        it('still refuses adding to and moving what it receives', async () => {
            const { supplier, form, email, phone } = await sendFormToSupplier();

            await client.post(`/resources/${supplier}/information/receives/fields`, { informationField: { fieldName: 'name' } }).expect(400);
            await client.post(`/resources/${supplier}/information/receives/fields`, { informationField: { fieldName: 'name', parentEntryId: form.entryId } }).expect(400);
            await client.post(`/resources/${supplier}/information/receives/objects`, { informationObject: { objectName: 'Address' } }).expect(400);
            await client.patch(`/resources/${supplier}/information/receives/${email.entryId}`, { parentEntryId: null }).expect(400);

            expect(await getDataSection(supplier, 'receives')).toEqual([form, email, phone]);
        });
    });

    // Everything that removing flows could change
    async function getStored() {
        const { resources } = (await client.get('/resources').expect(200)).body;
        const connections = (await client.get('/connections').expect(200)).body;
        return { resources, connections, flows: await getFlows() };
    }

    describe('everything from one resource to another', () => {
        function removeBetween(sourceId: string, targetId: string) {
            return client.post('/informationFlows/removeBetween', { sourceId, targetId });
        }

        // App A writes Form, with email in it, and phone to a file, and reads name from it. App B reads name as well
        async function shareFile() {
            const appA = await addResource('application', 'App A');
            const appB = await addResource('application', 'App B');
            const location = await addResource('fileLocation', 'Shared drive');
            const file = await addResource('file', 'Orders', location);
            const form = await addNew(appA, 'output', 'object', 'Form');
            await addNew(appA, 'output', 'field', 'email', form.entryId);
            const phone = await addNew(appA, 'output', 'field', 'phone');
            const name = await addNew(file, 'contains', 'field', 'name');
            await send('object', form.informationId, appA, file, 'contains');
            await send('field', phone.informationId, appA, file, 'contains');
            const read = [];
            for(const reader of [appA, appB]) {
                read.push((await client.post('/informationFlows', {
                    kind: 'field',
                    informationId: name.informationId,
                    source: { resourceId: file, dataSection: 'contains' },
                    target: { resourceId: reader, dataSection: 'input' }
                }).expect(201)).body);
            }
            expect(await getFlows()).toHaveLength(5);
            return { appA, appB, file, read };
        }

        it('removes the flows of an object and other information to a file, and nothing else', async () => {
            const { appA, file, read } = await shareFile();
            const before = await getStored();

            await removeBetween(appA, file).expect(200);

            expect(await getStored()).toEqual({ ...before, flows: read });
        });

        it('removes the flows of an object and other information from a file, and nothing else', async () => {
            const { appB, file } = await shareFile();
            const form = (await getDataSection(file, 'contains')).find((entry) => entry.kind === 'object');
            await client.post('/informationFlows', {
                kind: 'object',
                informationId: form.informationId,
                source: { resourceId: file, dataSection: 'contains' },
                target: { resourceId: appB, dataSection: 'input' }
            }).expect(201);
            const before = await getStored();
            expect(before.flows).toHaveLength(7);

            await removeBetween(file, appB).expect(200);

            expect(await getStored()).toEqual({ ...before, flows: before.flows.filter((flow) => flow.target.resourceId !== appB) });
        });

        it('is done when there are no flows any more', async () => {
            const { appA, file } = await shareFile();
            await removeBetween(appA, file).expect(200);
            const before = await getStored();

            await removeBetween(appA, file).expect(200);

            expect(await getStored()).toEqual(before);
        });

        it('is done when the file is gone', async () => {
            const { appA, file } = await shareFile();
            await client.delete(`/resources/${file}`).expect(200);
            const before = await getStored();

            await removeBetween(appA, file).expect(200);

            expect(await getStored()).toEqual(before);
        });

        it('is refused from another environment, and changes nothing', async () => {
            const { appA, file } = await shareFile();
            const before = await getStored();
            const other = await client.inNewEnvironment();

            const refused = await other.post('/informationFlows/removeBetween', { sourceId: appA, targetId: file }).expect(400);

            expect(refused.body.error).toMatch(/another environment/);
            expect(await getStored()).toEqual(before);
        });

        it.each([
            ['without the other end', (appA: string) => ({ sourceId: appA })],
            ['inside one resource', (appA: string) => ({ sourceId: appA, targetId: appA })]
        ])('is refused %s, and changes nothing', async (_what, getBody) => {
            const { appA } = await shareFile();
            const before = await getStored();

            await client.post('/informationFlows/removeBetween', getBody(appA)).expect(400);

            expect(await getStored()).toEqual(before);
        });
    });

    describe('several flows together', () => {
        function removeFlows(flowIds: unknown) {
            return client.post('/informationFlows/remove', { flowIds });
        }

        // App A has Form, with email in it, twice in its output: loose and in Order. It sends both on their own to App B:
        // one item in the list that stands for two flows. It also sends name
        async function sendFormTwice() {
            const appA = await addResource('application', 'App A');
            const appB = await addResource('application', 'App B');
            await connect(appA, appB);
            const form = await addNew(appA, 'output', 'object', 'Form');
            await addNew(appA, 'output', 'field', 'email', form.entryId);
            const order = await addNew(appA, 'output', 'object', 'Order');
            await client.post(`/resources/${appA}/information/output/objects`, {
                informationObject: { informationObjectId: form.informationId, parentEntryId: order.entryId }
            }).expect(201);
            const second = (await getDataSection(appA, 'output')).find((entry) => entry.informationId === form.informationId && entry.entryId !== form.entryId);
            const formFlows = [];
            for(const entryId of [form.entryId, second.entryId]) {
                formFlows.push((await client.post('/informationFlows', {
                    kind: 'object',
                    informationId: form.informationId,
                    source: { resourceId: appA, dataSection: 'output', entryId },
                    target: { resourceId: appB, dataSection: 'input' }
                }).expect(201)).body.id as string);
            }
            const name = await addNew(appA, 'output', 'field', 'name');
            const nameFlow = await send('field', name.informationId, appA, appB);
            expect(new Set(formFlows).size).toBe(2);
            expect(await getFlows()).toHaveLength(5);
            return { formFlows, nameFlow };
        }

        it('removes them with what went along in them, and nothing else', async () => {
            const { formFlows, nameFlow } = await sendFormTwice();
            const before = await getStored();

            await removeFlows(formFlows).expect(200);

            expect(await getStored()).toEqual({ ...before, flows: [nameFlow] });
        });

        it('removes the rest when one is already gone', async () => {
            const { formFlows, nameFlow } = await sendFormTwice();
            await client.post('/informationFlows/remove', { flowIds: [formFlows[0]] }).expect(200);
            const before = await getStored();
            expect(before.flows).toHaveLength(3);

            await removeFlows(formFlows).expect(200);

            expect(await getStored()).toEqual({ ...before, flows: [nameFlow] });
        });

        it('is done when all are already gone', async () => {
            const { formFlows, nameFlow } = await sendFormTwice();
            await removeFlows(formFlows).expect(200);

            await removeFlows(formFlows).expect(200);

            expect(await getFlows()).toEqual([nameFlow]);
        });

        it('is refused when one is in another environment, and changes nothing in either', async () => {
            const { formFlows } = await sendFormTwice();
            const before = await getStored();
            const first = client;
            client = await first.inNewEnvironment();
            viewId = (await client.get('/views').expect(200)).body[0].id;
            const { flow } = await sendEmail();

            const refused = await removeFlows([flow.id, formFlows[0]]).expect(400);

            expect(refused.body.error).toMatch(/another environment/);
            expect(await getFlows()).toEqual([flow]);
            client = first;
            expect(await getStored()).toEqual(before);
        });

        it.each([
            ['no list', undefined],
            ['a list with something else in it', (flowId: string) => [flowId, { $ne: null }]]
        ])('is refused for %s, and changes nothing', async (_what, getFlowIds) => {
            const { formFlows } = await sendFormTwice();
            const before = await getStored();

            await removeFlows(getFlowIds?.(formFlows[0]!)).expect(400);

            expect(await getStored()).toEqual(before);
        });
    });
});
