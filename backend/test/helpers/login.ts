import bcrypt from 'bcrypt';
import request from 'supertest';

import app from '../../src/app';
import Organisation from '../../src/models/organisatie.model';
import User from '../../src/models/user.model';

const EMAIL = 'test.user@example.com';
const PASSWORD = 'Test1234!';

type Method = 'get' | 'post' | 'patch' | 'delete';

export interface TestClient {
    environmentId: string;
    get(path: string): request.Test;
    post(path: string, body?: object): request.Test;
    patch(path: string, body?: object): request.Test;
    delete(path: string): request.Test;
    inNewEnvironment(): Promise<TestClient>;
}

export async function logInToFreshEnvironment(): Promise<TestClient> {
    const organisation = await Organisation.create({ name: 'Test organisation' });
    await User.create({
        email: EMAIL,
        password: await bcrypt.hash(PASSWORD, 4),
        organisationId: organisation._id,
        organisationRole: 'admin'
    });

    const login = await request(app).post('/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(200);
    // Passed on by hand: the cookie is secure, and a cookie jar does not send that over plain http
    const cookie = [login.headers['set-cookie']].flat().find((value) => value?.startsWith('accessToken='));
    if(!cookie) throw new Error('The login did not set a cookie');
    const accessToken = cookie.split(';')[0]!;

    // Reading the environments of an organisation without any makes a first one
    const environments = await request(app).get('/environments').set('Cookie', accessToken).expect(200);
    return createClient(accessToken, environments.body[0].id);
}

function createClient(accessToken: string, environmentId: string): TestClient {
    const call = (method: Method, path: string, body?: object) => {
        const test = request(app)[method](path).set('Cookie', accessToken).set('X-Environment-Id', environmentId);
        return body ? test.send(body) : test;
    };

    return {
        environmentId,
        get: (path) => call('get', path),
        post: (path, body) => call('post', path, body),
        patch: (path, body) => call('patch', path, body),
        delete: (path) => call('delete', path),
        inNewEnvironment: async () => {
            const environments = await call('post', '/environments', { name: 'Other environment' }).expect(201);
            return createClient(accessToken, environments.body.find((environment: any) => environment.name === 'Other environment').id);
        }
    };
}
