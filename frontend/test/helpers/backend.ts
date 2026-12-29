import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

import api from '../../src/helpers/axios';

// What the faked backend does with a request: answer it, or never answer because the network drops
type Reply = { status: number, data?: unknown } | 'no answer';

// Takes the place of the network under the real requests, so a request goes through everything the app does with it.
// reply: what to do with a request that changes something. A test can change what is stored while it is handled
export function fakeBackend(reply: (config: InternalAxiosRequestConfig) => Reply | Promise<Reply> = () => ({ status: 200 })) {
    const backend = {
        // What reading gives back
        stored: { resources: [] as unknown[], informationFlows: [] as unknown[], connections: [] as unknown[], apis: [] as unknown[] },
        canRead: true,
        // Every request that was sent, in order
        requests: [] as InternalAxiosRequestConfig[]
    };

    function read(url: string): Reply {
        if (!backend.canRead) return 'no answer';
        const { resources, ...lists } = backend.stored;
        if (url === '/resources') return { status: 200, data: { resources, informationFields: [], informationObjects: [] } };
        return { status: 200, data: lists[url.slice(1) as keyof typeof lists] };
    }

    api.defaults.adapter = async (config) => {
        backend.requests.push(config);
        const answer = config.method === 'get' ? read(config.url!) : await reply(config);
        if (answer === 'no answer') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
        const response: AxiosResponse = { status: answer.status, data: answer.data, statusText: '', headers: {}, config };
        if (answer.status >= 400) throw new AxiosError(`Request failed with status code ${answer.status}`, undefined, config, null, response);
        return response;
    };
    return backend;
}
