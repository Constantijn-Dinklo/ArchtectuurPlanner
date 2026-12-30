import { beforeEach, describe, expect, it } from 'vitest';

import { stepKey, useInformationChainService } from '../src/services/informationChain.service';
import type { DataSection } from '../src/types/resource.type';
import { createLandscape } from './helpers/landscape';

let landscape: ReturnType<typeof createLandscape>;
let appA: string;
let appB: string;
let script: string;
let supplier: string;

beforeEach(() => {
    landscape = createLandscape();
    appA = landscape.addResource('application', 'App A');
    appB = landscape.addResource('application', 'App B');
    script = landscape.addResource('script', 'Import', appB);
    supplier = landscape.addResource('external', 'Supplier');
});

type Information = ReturnType<typeof landscape.addField>;

function getRoutes({ kind, id }: Information) {
    return useInformationChainService().getChain(kind, id)!.chains.map(chain => chain.steps.map(stepKey));
}

function getLabels({ kind, id }: Information) {
    const service = useInformationChainService();
    return service.getChain(kind, id)!.chains.map(chain => chain.steps.map(service.getStepLabel));
}

const at = (resourceId: string, dataSection: DataSection, entryId?: string) => stepKey({ resourceId, dataSection, entryId });

function sendThroughScript(email: Information) {
    const [inScript, outScript] = [landscape.put(script, 'input', email), landscape.put(script, 'output', email)];
    landscape.send(landscape.put(appA, 'output', email), inScript, landscape.connect(appA, script));
    landscape.send(inScript, outScript);
    landscape.send(outScript, landscape.put(supplier, 'receives', email), landscape.connect(script, supplier));
}

describe('information that goes through a script', () => {
    it('has a step for its input and one for its output, with a link between them', () => {
        const email = landscape.addField('email', appA);
        sendThroughScript(email);

        expect(getRoutes(email)).toEqual([[at(appA, 'output'), at(script, 'input'), at(script, 'output'), at(supplier, 'receives')]]);
        expect(useInformationChainService().getChain('field', email.id)!.chains[0]!.links.map(link => link.unconnected)).toEqual([false, false, false]);
    });

    it('says which data section each step is, inside the application of the script', () => {
        const email = landscape.addField('email', appA);
        sendThroughScript(email);

        expect(getLabels(email)).toEqual([[
            'App A (output)', 'Import (script in App B, input)', 'Import (script in App B, output)', 'Supplier (receives)'
        ]]);
    });

    it('has a step for each when it is there more than once', () => {
        const email = landscape.addField('email', appA);
        const connection = landscape.connect(appA, script);
        const sent = landscape.put(appA, 'output', email);
        const received = [landscape.put(script, 'input', email), landscape.put(script, 'input', email)];
        received.forEach(entry => landscape.send(sent, entry, connection));

        expect(getRoutes(email)).toEqual(received.map(({ entryId }) => [at(appA, 'output'), at(script, 'input', entryId)]));
    });
});

it('what an external element provides and what it receives are two steps', () => {
    const email = landscape.addField('email');
    landscape.send(landscape.put(appA, 'output', email), landscape.put(supplier, 'receives', email), landscape.connect(appA, supplier));
    landscape.send(landscape.put(supplier, 'provides', email), landscape.put(appB, 'input', email), landscape.connect(supplier, appB));

    expect(getRoutes(email).sort()).toEqual([
        [at(appA, 'output'), at(supplier, 'receives')],
        [at(supplier, 'provides'), at(appB, 'input')]
    ].sort());
});

describe('the source', () => {
    it.each([
        { name: 'a script', getSource: () => script, sending: 'output' as const },
        { name: 'an external element', getSource: () => supplier, sending: 'provides' as const },
        { name: 'an application', getSource: () => appA, sending: 'output' as const }
    ])('starts the chain at what it sends: $name', ({ getSource, sending }) => {
        const source = getSource();
        const email = landscape.addField('email', source);
        landscape.send(landscape.put(source, sending, email), landscape.put(appB, 'input', email), landscape.connect(source, appB));

        const { chains } = useInformationChainService().getChain('field', email.id)!;
        expect(chains.map(chain => chain.steps.map(step => [stepKey(step), step.isSource]))).toEqual([[[at(source, sending), true], [at(appB, 'input'), false]]]);
    });

    it.each([{ name: 'a script', getSource: () => script }, { name: 'an application', getSource: () => appA }])('leaves out its own input when nothing feeds it: $name', ({ getSource }) => {
        const source = getSource();
        const email = landscape.addField('email', source);
        landscape.send(landscape.put(source, 'input', email), landscape.put(source, 'output', email));

        expect(getRoutes(email)).toEqual([[at(source, 'output')]]);
    });
});
