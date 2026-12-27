import { beforeEach, describe, expect, it } from 'vitest';

import { getWorstSeverity, useInformationProblemsService } from '../src/services/informationProblems.service';
import { useApiStore } from '../src/stores/api.store';
import type { Entry } from '../src/types/resource.type';
import { createLandscape } from './helpers/landscape';

let landscape: ReturnType<typeof createLandscape>;
let appA: string;
let appB: string;
let appC: string;

// App A has apis; App B and App C can receive from it
beforeEach(() => {
    landscape = createLandscape();
    appA = landscape.addResource('application', 'App A');
    appB = landscape.addResource('application', 'App B');
    appC = landscape.addResource('application', 'App C');
});

const getApi = (apiId: string) => useApiStore().getApi(apiId)!;

function getEntryProblems(apiId: string, entry: Entry) {
    return useInformationProblemsService().getApiEntryProblems(getApi(apiId), entry);
}

function getApiProblems(apiId: string) {
    return useInformationProblemsService().getApiProblems(getApi(apiId));
}

describe('what an api carries that its owner no longer has', () => {
    it('is an error, also when it still goes to a receiver', () => {
        const email = landscape.addField('email', appA);
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, email);
        const script = landscape.addResource('script', 'Nightly export', appA);
        landscape.send(landscape.put(script, 'output', email), landscape.put(appB, 'input', email), landscape.connect(appA, appB, api));

        expect(getEntryProblems(api, carried)).toMatchObject([
            { kind: 'notAtOwner', severity: 'error', place: { apiId: api, entryId: carried.entryId } }
        ]);
    });

    it('is no problem while the owner has it', () => {
        const email = landscape.addField('email', appA);
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, email);
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appB, 'input', email), landscape.connect(appA, appB, api));

        expect(getEntryProblems(api, carried)).toEqual([]);
        expect(getApiProblems(api)).toEqual([]);
    });
});

describe('what an api carries that nobody uses', () => {
    it('is a warning when no connection of the api uses it', () => {
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, email);
        landscape.connect(appA, appB, api);

        expect(getEntryProblems(api, carried)).toMatchObject([{ kind: 'notUsedInApi', severity: 'warning' }]);
        expect(getWorstSeverity(getApiProblems(api))).toBe('warning');
    });

    it('is no problem when one receiver uses it and another does not', () => {
        const email = landscape.addField('email', appA);
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, email);
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appB, 'input', email), landscape.connect(appA, appB, api));
        landscape.connect(appA, appC, api);

        expect(getEntryProblems(api, carried)).toEqual([]);
    });

    it('stays a warning when it is only used through another api', () => {
        const email = landscape.addField('email', appA);
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, email);
        landscape.connect(appA, appB, api);
        landscape.send(landscape.put(appA, 'output', email), landscape.put(appC, 'input', email),
            landscape.connect(appA, appC, landscape.addApi(appA, [email])));

        expect(getEntryProblems(api, carried)).toMatchObject([{ kind: 'notUsedInApi', severity: 'warning' }]);
    });
});

describe('an api that no connection uses', () => {
    it('has one warning, and what is in it has none', () => {
        const email = landscape.addField('email', appA);
        landscape.put(appA, 'output', email);
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, email);

        expect(getApiProblems(api)).toMatchObject([{ kind: 'unusedApi', severity: 'warning', place: { apiId: api } }]);
        expect(getEntryProblems(api, carried)).toEqual([]);
    });

    it('still shows an error in it, before its own warning', () => {
        const api = landscape.addApi(appA, []);
        const carried = landscape.putInApi(api, landscape.addField('email', appA));

        expect(getEntryProblems(api, carried)).toMatchObject([{ kind: 'notAtOwner', severity: 'error' }]);
        const problems = getApiProblems(api);
        expect(problems).toMatchObject([{ kind: 'notAtOwner', severity: 'error' }, { kind: 'unusedApi', severity: 'warning' }]);
        expect(problems[0]!.text).toContain('email');
    });
});

describe('an object in an api', () => {
    // App A has Person with Address in it, and street in the Address when hasStreet. The api carries all of it
    function carryPerson(hasStreet: boolean) {
        const street = landscape.addField('street', appA);
        const address = landscape.addObject('Address', [street], appA);
        const person = landscape.addObject('Person', [address], appA);
        const personAtA = landscape.put(appA, 'output', person);
        const addressAtA = landscape.put(appA, 'output', address, personAtA);
        if (hasStreet) landscape.put(appA, 'output', street, addressAtA);
        const api = landscape.addApi(appA, []);
        const personInApi = landscape.putInApi(api, person);
        const addressInApi = landscape.putInApi(api, address, personInApi);
        const streetInApi = landscape.putInApi(api, street, addressInApi);

        // Person and Address go to App B, without the street
        const connection = landscape.connect(appA, appB, api);
        const personAtB = landscape.put(appB, 'input', person);
        landscape.send(personAtA, personAtB, connection);
        landscape.send(addressAtA, landscape.put(appB, 'input', address, personAtB), connection);
        return { api, personInApi, streetInApi, street };
    }

    it('has the error of a part two levels deep, before the warnings, and names the part', () => {
        const { api, personInApi, streetInApi } = carryPerson(false);

        const problems = getEntryProblems(api, personInApi);
        expect(problems).toMatchObject([
            { kind: 'notAtOwner', severity: 'error', place: { entryId: streetInApi.entryId } },
            { kind: 'notUsedInApi', severity: 'warning', place: { entryId: streetInApi.entryId } }
        ]);
        expect(problems[0]!.text).toMatch(/Address.*street/);
    });

    it('has a warning when only a part is not used', () => {
        const { api, personInApi, streetInApi } = carryPerson(true);

        expect(getEntryProblems(api, personInApi)).toMatchObject([
            { kind: 'notUsedInApi', severity: 'warning', place: { entryId: streetInApi.entryId } }
        ]);
    });

    it('counts as used when something in it goes through the api on its own', () => {
        const name = landscape.addField('name', appA);
        const form = landscape.addObject('Form', [name], appA);
        const nameAtA = landscape.put(appA, 'output', name, landscape.put(appA, 'output', form));
        const api = landscape.addApi(appA, []);
        const formInApi = landscape.putInApi(api, form);
        landscape.putInApi(api, name, formInApi);
        landscape.send(nameAtA, landscape.put(appB, 'input', name), landscape.connect(appA, appB, api));

        expect(getEntryProblems(api, formInApi)).toEqual([]);
    });
});
