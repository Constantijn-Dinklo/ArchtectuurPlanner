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

        await client.delete(`/informationFlows/${flow.id}`).expect(200);

        expect(await getFlows()).toEqual([]);
        expect(await getDataSection(appA, 'output')).toEqual(output);
        expect(await getDataSection(appB, 'input')).toEqual(input);
    });

    it('lets the entry that was kept be linked again', async () => {
        const { appA, appB, connectionId, email, flow } = await sendEmail();
        const { entryId } = flow.target;
        await client.delete(`/informationFlows/${flow.id}`).expect(200);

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
        await client.delete(`/informationFlows/${flow.id}`).expect(200);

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
        await client.delete(`/informationFlows/${flow.id}`).expect(200);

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

        await client.delete(`/informationFlows/${flow.id}`).expect(200);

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

        await client.delete(`/informationFlows/${flow.id}`).expect(200);

        expect(await getFlows()).toEqual([forwarded]);
        expect(await getDataSection(appB, 'output')).toEqual([expect.objectContaining({ entryId: forwarded.target.entryId })]);
    });

    it('keeps what an endpoint uses when the flow from the output of its application goes', async () => {
        const app = await addResource('application', 'App A');
        const endpoint = await addResource('endpoint', 'Dashboard', app);
        const email = await addNew(app, 'output', 'field', 'email');
        const flow = await forward(email.informationId, { resourceId: app, dataSection: 'output' }, { resourceId: endpoint, dataSection: 'uses' });

        await client.delete(`/informationFlows/${flow.id}`).expect(200);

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

        it.each<[string, (sent: Sent) => string]>([
            ['the flow is removed by hand', ({ flow }) => `/informationFlows/${flow.id}`],
            ['the connection is deleted', ({ connectionId }) => `/connections/${connectionId}`],
            ['the sender no longer has it', ({ script, email }) => `/resources/${script}/information/output/${email.entryId}`],
            ['the sender is deleted', ({ script }) => `/resources/${script}`]
        ])('keeps what it receives when %s', async (_cause, getPath) => {
            const sent = await sendEmailToSupplier();
            const received = await getDataSection(sent.supplier, 'receives');
            expect(received).toHaveLength(1);

            await client.delete(getPath(sent)).expect(200);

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
            await client.delete(`/informationFlows/${flow.id}`).expect(200);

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
            if (!isBrought) await client.delete(`/informationFlows/${flow.id}`).expect(200);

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
});
