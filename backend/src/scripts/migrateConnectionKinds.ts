import dotenv from "dotenv";
dotenv.config();

import mongoose from 'mongoose';

// One time: the connection kinds 'email' and 'feature' are gone. A connection of either kind becomes 'unknown', so
// what goes through it stays and shows as a gap until someone sets how it goes.
//
// npm run migrate:connection-kinds              shows what would change (nothing is changed)
// npm run migrate:connection-kinds -- confirm   changes it
// (a plain 'confirm': PowerShell drops the '--', and npm then keeps '--confirm' for itself)

const REMOVED_KINDS = ['email', 'feature'];

async function migrate(confirm: boolean) {
    const connections = mongoose.connection.db!.collection('connections');
    const removed = await connections.find({ kind: { $in: REMOVED_KINDS } }).toArray();
    console.log(`  'email' or 'feature' connections that become 'unknown': ${removed.length}`);

    if(!confirm) {
        console.log('\nNothing was changed (dry run): add confirm to change it.');
        return;
    }
    if(removed.length) await connections.updateMany({ kind: { $in: REMOVED_KINDS } }, { $set: { kind: 'unknown', updatedAt: new Date() } });
    console.log('\nDone.');
}

async function main() {
    if(!process.env.MONGO_URI) throw new Error('MONGO_URI is missing in .env');
    await mongoose.connect(process.env.MONGO_URI);
    try {
        const confirm = process.argv.slice(2).some((arg) => arg === 'confirm' || arg === '--confirm');
        console.log(confirm ? 'Changing:' : 'Would change (dry run):');
        await migrate(confirm);
    }
    finally {
        await mongoose.disconnect();
    }
}

main().catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
});
