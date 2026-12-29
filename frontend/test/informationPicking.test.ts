import { beforeEach, describe, expect, it } from 'vitest';

import { useInformationPickingService } from '../src/services/informationPicking.service';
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
