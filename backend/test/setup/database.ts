import { afterAll, beforeAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

// Every test file gets its own in-memory MongoDB, and every test starts with it empty. It is a replica set of one, as
// transactions need one (ADR 0001)
let server: MongoMemoryReplSet;

beforeAll(async () => {
    server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(server.getUri());
    // The collections and indexes are made when connecting: a transaction cannot use a collection while that goes on
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

// The documents are removed, not the collections, so the indexes (such as a unique e-mail address) stay
beforeEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
    await mongoose.disconnect();
    await server?.stop();
});
