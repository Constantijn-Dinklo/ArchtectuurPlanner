import { expect, it } from 'vitest';

import { useInformationChainService } from '../src/services/informationChain.service';
import { useInformationProblemsService } from '../src/services/informationProblems.service';
import { useApiStore } from '../src/stores/api.store';
import { createLandscape } from './helpers/landscape';

it('the problems of what an api carries do not show in the information chain', () => {
    const landscape = createLandscape();
    const appA = landscape.addResource('application', 'App A');
    const appB = landscape.addResource('application', 'App B');
    const appC = landscape.addResource('application', 'App C');
    const email = landscape.addField('email', appA);
    const phone = landscape.addField('phone', appA);
    const emailAtA = landscape.put(appA, 'output', email);
    const emailAtB = landscape.put(appB, 'input', email);
    landscape.send(emailAtA, emailAtB, landscape.connect(appA, appB));

    const before = useInformationChainService().getChain('field', email.id)!.problems;

    // Another api carries email, but nobody uses it there, and phone, which App A does not have
    const api = landscape.addApi(appA, [email, phone]);
    landscape.connect(appA, appC, api);
    expect(useInformationProblemsService().getApiProblems(useApiStore().getApi(api)!).length).toBeGreaterThan(0);

    const chain = useInformationChainService().getChain('field', email.id)!;
    expect(chain.problems).toEqual(before);
    expect(chain.status).toBe('complete');
});
