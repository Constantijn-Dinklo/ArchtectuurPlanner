import { beforeEach, describe, expect, it } from 'vitest';
import { logInToFreshEnvironment, TestClient } from './helpers/login';

// Everything picked under what the other end sends goes there in one request, completely or not at all
describe('sending everything that was picked', () => {
    let client: TestClient;
    let viewId: string;
    let appA: string;
    let appB: string;

    beforeEach(async () => {
        client = await logInToFreshEnvironment();
        viewId = (await client.get('/views').expect(200)).body[0].id;
        appA = await addResource('application', 'App A');
        appB = await addResource('application', 'App B');
    });

    async function addResource(type: string, name: string, parentId?: string) {
        return (await client.post('/resources', { type, name, viewId, parentId }).expect(201)).body.resource.id as string;
    }

    // From App A to App B
    async function addWay(kind: string, apiId?: string) {
        return (await client.post('/connections', {
            kind,
            apiId,
            source: { id: appA, type: 'application' },
            target: { id: appB, type: 'application' }
        }).expect(201)).body.id as string;
    }

    type Entry = { kind: 'field' | 'object', informationId: string, entryId: string };

    // New information in the output of App A, loose or in the entry of an object
    async function addOutput(kind: 'field' | 'object', name: string, parentEntryId?: string): Promise<Entry> {
        const body = kind === 'field'
            ? { informationField: { fieldName: name, parentEntryId } }
            : { informationObject: { objectName: name, parentEntryId } };
        await client.post(`/resources/${appA}/information/output/${kind}s`, body).expect(201);
        const { informationFields, informationObjects } = (await client.get('/resources').expect(200)).body;
        const information = [...informationFields, ...informationObjects].find((candidate: any) => (candidate.fieldName ?? candidate.objectName) === name);
        const entry = (await getEntries(appA, 'output')).find((candidate) => candidate.informationId === information.id);
        return { kind, informationId: information.id, entryId: entry.entryId };
    }

    async function getEntries(resourceId: string, dataSection: string) {
        const { resources } = (await client.get('/resources').expect(200)).body;
        return resources.find((resource: any) => resource.id === resourceId).information[dataSection] as any[];
    }

    // What is in a data section, by name: { email: {}, Form: { phone: {} } }
    async function getTree(resourceId: string, dataSection: string) {
        const entries = await getEntries(resourceId, dataSection);
        const { informationFields, informationObjects } = (await client.get('/resources').expect(200)).body;
        const names = new Map([...informationFields, ...informationObjects].map((each: any) => [each.id, each.fieldName ?? each.objectName]));
        const within = (parentEntryId: string | null): any => Object.fromEntries(entries
            .filter((entry) => entry.parentEntryId === parentEntryId)
            .map((entry) => [names.get(entry.informationId), within(entry.entryId)]));
        return within(null);
    }

    async function getFlows() {
        return (await client.get('/informationFlows').expect(200)).body as any[];
    }

    // The entry in the input of App B that this one of App A arrived at
    async function getArrivedAt({ entryId }: Entry) {
        return (await getFlows()).find((flow) => flow.source.entryId === entryId).target.entryId as string;
    }

    // Everything sending could change
    async function getStored() {
        return {
            resources: (await client.get('/resources').expect(200)).body,
            connections: (await client.get('/connections').expect(200)).body,
            apis: (await client.get('/apis').expect(200)).body,
            flows: await getFlows()
        };
    }

    const send = (entry: Entry, more: { parentEntryId?: string, leaveOut?: string[] } = {}) => ({ type: 'send', ...entry, ...more });

    // From the output of App A to the input of App B, unless it says otherwise
    function sendPicks(picks: object[], connectionId?: string, target: object = { resourceId: appB, dataSection: 'input' }) {
        return client.post('/informationFlows/sendPicks', { source: { resourceId: appA, dataSection: 'output' }, target, connectionId, picks });
    }

    async function expectRefused(request: () => ReturnType<typeof sendPicks>, reason: RegExp) {
        const before = await getStored();
        const refused = await request().expect(400);
        expect(refused.body.error).toMatch(reason);
        expect(await getStored()).toEqual(before);
    }

    it('sends fields and objects, without the part that is left out, and into an object that is already there', async () => {
        const byHand = await addWay('manual');
        const person = await addOutput('object', 'Person');
        const name = await addOutput('field', 'name', person.entryId);
        const age = await addOutput('field', 'age', person.entryId);
        await sendPicks([send(person, { leaveOut: [name.entryId, age.entryId] })], byHand).expect(201);
        expect(await getTree(appB, 'input')).toEqual({ Person: {} });

        const email = await addOutput('field', 'email');
        const form = await addOutput('object', 'Form');
        await addOutput('field', 'phone', form.entryId);
        const address = await addOutput('object', 'Address', form.entryId);
        await addOutput('field', 'street', address.entryId);

        await sendPicks([
            send(email),
            send(form, { leaveOut: [address.entryId] }),
            send(name, { parentEntryId: await getArrivedAt(person) })
        ], byHand).expect(201);

        expect(await getTree(appB, 'input')).toEqual({ Person: { name: {} }, email: {}, Form: { phone: {} } });
        const flows = await getFlows();
        expect(flows).toHaveLength(5);
        expect(flows.every((flow) => flow.connectionId === byHand)).toBe(true);
    });

    describe('when a pick after valid ones is refused, nothing is sent and the reason names it', () => {
        it('because App A no longer has it', async () => {
            const byHand = await addWay('manual');
            const email = await addOutput('field', 'email');
            const phone = await addOutput('field', 'phone');
            await client.delete(`/resources/${appA}/information/output/${phone.entryId}`).expect(200);

            await expectRefused(() => sendPicks([send(email), send(phone)], byHand), /App A does not have phone in its output/);
        });

        it('because the api does not carry it', async () => {
            const email = await addOutput('field', 'email');
            const phone = await addOutput('field', 'phone');
            const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
            await client.post(`/apis/${api.id}/information`, { kind: 'field', informationId: email.informationId }).expect(201);
            const throughApi = await addWay('api', api.id);

            await expectRefused(() => sendPicks([send(email), send(phone)], throughApi), /^phone cannot go through this connection/);
        });

        it('because it already goes there, but not in the object it was picked for', async () => {
            const byHand = await addWay('manual');
            const email = await addOutput('field', 'email');
            const form = await addOutput('object', 'Form');
            const phone = await addOutput('field', 'phone', form.entryId);
            await sendPicks([send(phone), send(form, { leaveOut: [phone.entryId] })], byHand).expect(201);

            const parentEntryId = await getArrivedAt(form);
            await expectRefused(() => sendPicks([send(email), send(phone, { parentEntryId })], byHand), /^phone already goes from there to the input of App B/);
        });

        it('because the object it goes in is no longer there', async () => {
            const byHand = await addWay('manual');
            const email = await addOutput('field', 'email');
            const form = await addOutput('object', 'Form');
            const phone = await addOutput('field', 'phone', form.entryId);
            await sendPicks([send(form, { leaveOut: [phone.entryId] })], byHand).expect(201);
            const parentEntryId = await getArrivedAt(form);
            await client.delete(`/resources/${appB}/information/input/${parentEntryId}`).expect(200);

            await expectRefused(() => sendPicks([send(email), send(phone, { parentEntryId })], byHand), /^phone cannot go in the object.*no longer in the input of App B/);
        });
    });

    it('is refused when it says nothing to send, or something unknown to do', async () => {
        const byHand = await addWay('manual');
        const email = await addOutput('field', 'email');

        await expectRefused(() => sendPicks([], byHand), /Choose the information to send/);
        await expectRefused(() => sendPicks([send(email), { ...send(email), type: 'other' }], byHand), /Unknown kind of pick/);
    });

    // What App B already has, that nothing brings yet: picked to be linked again or to come from App A
    describe('together with what is already here', () => {
        // Information in the input of App B without a flow: new, or the same as this one of App A
        async function addInput(kind: 'field' | 'object', information: string | Entry, parentEntryId?: string): Promise<Entry> {
            const isNew = typeof information === 'string';
            const body = kind === 'field'
                ? { informationField: { ...isNew ? { fieldName: information } : { informationFieldId: information.informationId }, parentEntryId } }
                : { informationObject: { ...isNew ? { objectName: information } : { informationObjectId: information.informationId }, parentEntryId } };
            const before = await getEntries(appB, 'input');
            await client.post(`/resources/${appB}/information/input/${kind}s`, body).expect(201);
            const added = (await getEntries(appB, 'input')).find((entry) => !before.some((there) => there.entryId === entry.entryId));
            return { kind, informationId: added.informationId, entryId: added.entryId };
        }

        // Through an api of App A that carries nothing yet
        async function addApiWay() {
            const api = (await client.post('/apis', { url: '/orders', ownerId: appA }).expect(201)).body;
            return { apiId: api.id as string, throughApi: await addWay('api', api.id) };
        }

        const linkAgain = (entry: Entry) => ({ type: 'linkAgain', ...entry });
        const comesFrom = (entry: Entry) => ({ type: 'comesFrom', ...entry });

        it('sends, links again and lets come from there in one request', async () => {
            const byHand = await addWay('manual');
            const email = await addOutput('field', 'email');
            const phone = await addOutput('field', 'phone');
            const phoneHere = await addInput('field', phone);
            const formHere = await addInput('object', 'Form');
            const streetHere = await addInput('field', 'street', formHere.entryId);

            await sendPicks([send(email), linkAgain(phoneHere), comesFrom(formHere)], byHand).expect(201);

            // Linking again adds nothing to App A, what comes from there does
            expect(await getTree(appA, 'output')).toEqual({ email: {}, phone: {}, Form: { street: {} } });
            expect(await getTree(appB, 'input')).toEqual({ phone: {}, Form: { street: {} }, email: {} });
            const flows = await getFlows();
            expect(flows).toHaveLength(4);
            expect(flows.every((flow) => flow.connectionId === byHand)).toBe(true);
            expect(flows.find((flow) => flow.target.entryId === phoneHere.entryId).source.entryId).toBe(phone.entryId);
            expect(flows.map((flow) => flow.target.entryId)).toEqual(expect.arrayContaining([formHere.entryId, streetHere.entryId]));
        });

        it('links again through an api that does not carry it yet, and adds it to the api', async () => {
            const { apiId, throughApi } = await addApiWay();
            const email = await addOutput('field', 'email');
            const emailHere = await addInput('field', email);

            await sendPicks([linkAgain(emailHere)], throughApi).expect(201);

            const { apis, flows } = await getStored();
            expect(apis.find((api: any) => api.id === apiId).information).toEqual([expect.objectContaining({ informationId: email.informationId })]);
            expect(flows).toEqual([expect.objectContaining({
                source: expect.objectContaining({ entryId: email.entryId }),
                target: expect.objectContaining({ entryId: emailHere.entryId }),
                connectionId: throughApi
            })]);
        });

        it('links again what the object sent along with it already brought', async () => {
            const byHand = await addWay('manual');
            const form = await addOutput('object', 'Form');
            const phone = await addOutput('field', 'phone', form.entryId);
            const formHere = await addInput('object', form);
            const phoneHere = (await getEntries(appB, 'input')).find((entry) => entry.parentEntryId === formHere.entryId);

            await sendPicks([send(form), linkAgain({ ...phone, entryId: phoneHere.entryId })], byHand).expect(201);

            expect(await getTree(appB, 'input')).toEqual({ Form: { phone: {} } });
            expect(await getFlows()).toHaveLength(2);
        });

        describe('when one pick is refused, nothing changes in either group, also not in the api', () => {
            it('link again, because App A no longer has it', async () => {
                const { throughApi } = await addApiWay();
                const email = await addOutput('field', 'email');
                const phone = await addOutput('field', 'phone');
                const emailHere = await addInput('field', email);
                const phoneHere = await addInput('field', phone);
                const ageHere = await addInput('field', 'age');
                await client.delete(`/resources/${appA}/information/output/${phone.entryId}`).expect(200);

                await expectRefused(
                    () => sendPicks([linkAgain(emailHere), comesFrom(ageHere), linkAgain(phoneHere)], throughApi),
                    /App A no longer has phone in its output/
                );
            });

            it('comes from, because App A has it by now', async () => {
                const { throughApi } = await addApiWay();
                const email = await addOutput('field', 'email');
                const emailHere = await addInput('field', email);
                const ageHere = await addInput('field', 'age');
                const phoneHere = await addInput('field', 'phone');
                await client.post(`/resources/${appA}/information/output/fields`, { informationField: { informationFieldId: phoneHere.informationId } }).expect(201);

                await expectRefused(
                    () => sendPicks([linkAgain(emailHere), comesFrom(ageHere), comesFrom(phoneHere)], throughApi),
                    /App A already has phone in its output/
                );
            });

            it('one that is sent, after ones that are already here', async () => {
                const { throughApi } = await addApiWay();
                const email = await addOutput('field', 'email');
                const notCarried = await addOutput('field', 'phone');
                const emailHere = await addInput('field', email);
                const ageHere = await addInput('field', 'age');

                await expectRefused(
                    () => sendPicks([linkAgain(emailHere), comesFrom(ageHere), send(notCarried)], throughApi),
                    /^phone cannot go through this connection/
                );
            });

            it('one that is already here, after one that is sent', async () => {
                const byHand = await addWay('manual');
                const email = await addOutput('field', 'email');
                const phoneHere = await addInput('field', 'phone');

                await expectRefused(() => sendPicks([send(email), linkAgain(phoneHere)], byHand), /App A no longer has phone in its output/);
            });

            it.each([['linkAgain'], ['comesFrom']])('%s, because it is no longer here', async (type) => {
                const byHand = await addWay('manual');
                const email = await addOutput('field', 'email');
                const phoneHere = await addInput('field', 'phone');
                await client.delete(`/resources/${appB}/information/input/${phoneHere.entryId}`).expect(200);

                await expectRefused(() => sendPicks([send(email), { type, ...phoneHere }], byHand), /App B no longer has phone in its input/);
            });

            it.each([['linkAgain'], ['comesFrom']])('%s, because something else brings it by now', async (type) => {
                const byHand = await addWay('manual');
                const another = await addWay('unknown');
                const email = await addOutput('field', 'email');
                const phone = await addOutput('field', 'phone');
                const phoneHere = await addInput('field', phone);
                await sendPicks([linkAgain(phoneHere)], another).expect(201);

                await expectRefused(() => sendPicks([send(email), { type, ...phoneHere }], byHand), /Something already brings phone here/);
            });
        });

        describe('is refused when the same information is picked twice', () => {
            it.each([['linkAgain'], ['comesFrom']])('loose and in a Form: %s', async (type) => {
                const byHand = await addWay('manual');
                const emailHere = await addInput('field', 'email');
                const formHere = await addInput('object', 'Form');
                const inForm = await addInput('field', emailHere, formHere.entryId);
                if(type === 'linkAgain') await client.post(`/resources/${appA}/information/output/fields`, { informationField: { informationFieldId: emailHere.informationId } }).expect(201);

                await expectRefused(() => sendPicks([{ type, ...emailHere }, { type, ...inForm }], byHand), /^email was picked twice/);
            });

            it('loose and with the whole Form, in either order', async () => {
                const byHand = await addWay('manual');
                const emailHere = await addInput('field', 'email');
                const formHere = await addInput('object', 'Form');
                await addInput('field', emailHere, formHere.entryId);

                await expectRefused(() => sendPicks([comesFrom(emailHere), comesFrom(formHere)], byHand), /^email was picked twice/);
                await expectRefused(() => sendPicks([comesFrom(formHere), comesFrom(emailHere)], byHand), /^email was picked twice/);
            });
        });

        it('takes two objects that have the same information in them', async () => {
            const byHand = await addWay('manual');
            const formHere = await addInput('object', 'Form');
            const emailHere = await addInput('field', 'email', formHere.entryId);
            const personHere = await addInput('object', 'Person');
            await addInput('field', emailHere, personHere.entryId);

            await sendPicks([comesFrom(formHere), comesFrom(personHere)], byHand).expect(201);

            expect(await getTree(appA, 'output')).toEqual({ Form: { email: {} }, Person: { email: {} } });
        });
    });

    describe.each([
        ['table', 'database', 'database'],
        ['file', 'fileLocation', 'file']
    ])('to a %s, without a chosen connection', (type, holderType, connectionKind) => {
        let holder: string;
        let target: { resourceId: string, dataSection: string };

        beforeEach(async () => {
            holder = await addResource(holderType, 'Storage');
            target = { resourceId: await addResource(type, 'Customers', holder), dataSection: 'contains' };
        });

        it('goes through the connection of what it is in, made by the first pick', async () => {
            const email = await addOutput('field', 'email');
            const phone = await addOutput('field', 'phone');

            await sendPicks([send(email), send(phone)], undefined, target).expect(201);

            const { connections, flows } = await getStored();
            expect(connections).toEqual([expect.objectContaining({
                kind: connectionKind,
                source: expect.objectContaining({ id: appA }),
                target: expect.objectContaining({ id: holder })
            })]);
            expect(flows.map((flow) => flow.connectionId)).toEqual([connections[0].id, connections[0].id]);
            expect(await getTree(target.resourceId, 'contains')).toEqual({ email: {}, phone: {} });
        });

        it('a pick sees what the ones before it did: the same field arrives at one entry', async () => {
            const email = await addOutput('field', 'email');
            const form = await addOutput('object', 'Form');
            await client.post(`/resources/${appA}/information/output/fields`, { informationField: { informationFieldId: email.informationId, parentEntryId: form.entryId } }).expect(201);
            const inForm = (await getEntries(appA, 'output')).find((entry) => entry.parentEntryId === form.entryId);

            await sendPicks([send(email), send({ ...email, entryId: inForm.entryId })], undefined, target).expect(201);

            const [column, ...others] = await getEntries(target.resourceId, 'contains');
            expect(others).toEqual([]);
            expect((await getFlows()).map((flow) => flow.target.entryId)).toEqual([column.entryId, column.entryId]);
        });
    });

    it('makes no connection either when a later pick is refused', async () => {
        const database = await addResource('database', 'Storage');
        const table = await addResource('table', 'Customers', database);
        const email = await addOutput('field', 'email');
        const form = await addOutput('object', 'Form');

        await expectRefused(
            () => sendPicks([send(email), send(form)], undefined, { resourceId: table, dataSection: 'contains' }),
            /only holds fields: send the fields of Form instead/
        );
    });
});
