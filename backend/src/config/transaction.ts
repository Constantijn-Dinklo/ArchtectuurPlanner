import mongoose from 'mongoose';

// Mongoose passes the session of a transaction to every call made through its models by itself. A call on the native
// collection (Model.collection) does not get it, and is not part of the transaction
mongoose.set('transactionAsyncLocalStorage', true);

// Runs one user action completely or not at all: when it throws, nothing it changed in the database is kept. The
// database has to be a replica set (ADR 0001).
// - MongoDB can ask to do it again, for example when someone else changes the same thing at that moment. So the
//   operation has no effects outside the database, and answering the request comes after it
// - Its database calls run one after another, never at the same time (no Promise.all)
// - Start it once, around the whole action (in the route): one inside another would be a transaction of its own
export function runInTransaction<T>(operation: () => Promise<T>): Promise<T> {
    return mongoose.connection.transaction(operation);
}
