import { TestClient } from './login';

interface End {
    resourceId: string;
    dataSection: string;
}

interface Sending {
    kind: string;
    informationId: string;
    // Without an entry: the loose one that has the information, otherwise the first
    source: End & { entryId?: string };
    target: End & { parentEntryId?: string };
    connectionId?: string;
}

// Sends one piece of information from one resource to another, as the only pick. Returns its flow
export async function sendInformation(client: TestClient, { kind, informationId, source, target, connectionId }: Sending) {
    const { parentEntryId, ...to } = target;
    const { entryId = await findEntryId(client, source, informationId), ...from } = source;
    const flows = (await client.post('/informationFlows/sendPicks', {
        source: from,
        target: to,
        connectionId,
        picks: [{ type: 'send', kind, informationId, entryId, parentEntryId }]
    }).expect(201)).body;
    return flows[0];
}

async function findEntryId(client: TestClient, { resourceId, dataSection }: End, informationId: string) {
    const { resources } = (await client.get('/resources').expect(200)).body;
    const entries = resources.find((resource: any) => resource.id === resourceId).information[dataSection]
        .filter((entry: any) => entry.informationId === informationId);
    return (entries.find((entry: any) => !entry.parentEntryId) ?? entries[0]).entryId as string;
}
