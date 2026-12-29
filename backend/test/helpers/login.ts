import bcrypt from 'bcrypt';
import request from 'supertest';

import app from '../../src/app';
import Organisation from '../../src/models/organisatie.model';
import User from '../../src/models/user.model';

const EMAIL = 'test.user@example.com';
const PASSWORD = 'Test1234!';

type Method = 'get' | 'post' | 'patch' | 'delete';

// Calls the app as the logged in test user, in its environment
export interface TestClient {
    environmentId: string;
    get(path: string): request.Test;
    post(path: string, body?: object): request.Test;
    patch(path: string, body?: object): request.Test;
    delete(path: string): request.Test;
    // The same user in a new environment
    inNewEnvironment(): Promise<TestClient>;
}

// Adds a test user to a fresh environment and logs it in. There is no public signup, so the user and its organisation
// are made directly; everything after that goes through the routes. The login cookie is secure, which a cookie jar does
// not send over plain http, so it is passed on by hand
export async function logInToFreshEnvironment(): Promise<TestClient> {
    const organisation = await Organisation.create({ name: 'Test organisation' });
    await User.create({
        email: EMAIL,
        password: await bcrypt.hash(PASSWORD, 4),
        organisationId: organisation._id,
        organisationRole: 'admin'
    });

    const login = await request(app).post('/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(200);
    const cookie = [login.headers['set-cookie']].flat().find((value) => value?.startsWith('accessToken='));
    if(!cookie) throw new Error('The login did not set a cookie');
    const accessToken = cookie.split(';')[0]!;

    // An organisation without environments gets a first one when its environments are read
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
