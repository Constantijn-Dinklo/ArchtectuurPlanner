import { beforeEach, describe, expect, it } from 'vitest';

import { useDataSectionInformationService } from '../src/services/dataSectionInformation.service';
import { useInformationPickingService } from '../src/services/informationPicking.service';
import type { Picked } from '../src/types/informationTree.types';
import { fakeBackend } from './helpers/backend';
import { createLandscape } from './helpers/landscape';

describe('what is picked in an object that already goes there', () => {
    let landscape: ReturnType<typeof createLandscape>;
    beforeEach(() => { landscape = createLandscape(); });

    it('arrives in the object that came the same way, when it goes there two ways', () => {
        const appA = landscape.addResource('application', 'App A');
        const appB = landscape.addResource('application', 'App B');
        const person = landscape.addObject('Person', []);
        const sent = landscape.put(appA, 'output', person);
        const byHand = landscape.connect(appA, appB);
        const unknown = landscape.connectUnknown(appA, appB);
        const arrivedByHand = landscape.put(appB, 'input', person);
        const arrivedUnknown = landscape.put(appB, 'input', person);
        landscape.send(sent, arrivedByHand, byHand);
        landscape.send(sent, arrivedUnknown, unknown);
        const { getArrivalOf } = useInformationPickingService();
        const input = { resourceId: appB, dataSection: 'input' };

        expect(getArrivalOf(sent.entryId, input, byHand)).toBe(arrivedByHand.entryId);
        expect(getArrivalOf(sent.entryId, input, unknown)).toBe(arrivedUnknown.entryId);
    });
});

// The picker only closes and forgets the picks when all of them were saved
describe('forwarding what was picked', () => {
    function pickTwo() {
        const landscape = createLandscape();
        const app = landscape.addResource('application', 'App A');
        const picked = ['email', 'phone'].map((name): Picked => {
            const field = landscape.addField(name);
            const entry = landscape.put(app, 'input', field);
            return { node: { key: entry.entryId, kind: 'field', informationId: field.id, entryId: entry.entryId, label: name, children: [] }, leaveOut: [] };
        });
        const stored = { id: app, type: 'application', name: 'App A', description: '', parentId: null, information: { input: [], output: [] } };
        const forward = () => useDataSectionInformationService().addPicked({ resourceId: app, dataSection: 'input' }, { resourceId: app, dataSection: 'output' }, picked);
        return { stored, forward };
    }

    it('says that it was saved when every pick was', async () => {
        const { stored, forward } = pickTwo();
        const backend = fakeBackend(() => ({ status: 201, data: { resource: stored, informationFields: [], informationObjects: [] } }));

        expect(await forward()).toBe(true);

        expect(backend.requests.filter(({ method }) => method === 'post')).toHaveLength(2);
    });

    it('stops at the first that is refused, and says that not everything was saved', async () => {
        const { forward } = pickTwo();
        const backend = fakeBackend(() => ({ status: 400, data: { error: 'App A no longer has email in its input' } }));

        expect(await forward()).toBe(false);

        expect(backend.requests.filter(({ method }) => method === 'post')).toHaveLength(1);
    });
});
