import mongoose from 'mongoose';

// Without this, calls inside a transaction are not part of it, unless each gets the session
mongoose.set('transactionAsyncLocalStorage', true);

export function runInTransaction<T>(operation: () => Promise<T>): Promise<T> {
    return mongoose.connection.transaction(operation);
}
