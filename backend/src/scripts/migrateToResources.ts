import dotenv from "dotenv";
dotenv.config();

import mongoose from 'mongoose';

// One time: moves the applications, databases, file locations, servers, external elements and components into the one
// resources collection. Every resource keeps its id, so its connections, flows, view nodes, apis and endpoints
// stay with it.
// - the information of a resource goes into its data sections: { fieldIds, objectIds } per data section. The position of the
//   information of an application goes: whether it is received follows from its flows
// - a server no longer keeps a list of what is in it: each resource gets the server as its parent
// - a component gets the resource it is part of as its parent, and its kind as its type
// The old collections are kept, so nothing is lost; remove them by hand once the app works.
//
// npm run migrate:resources              shows what would be moved (nothing is changed)
// npm run migrate:resources -- confirm   moves it
// (a plain 'confirm': PowerShell drops the '--', and npm then keeps '--confirm' for itself)

type Doc = Record<string, any>;

const ids = (refs: Doc[] | undefined, key: string) => (refs ?? []).map((ref) => ref[key]);
const dataSection = (fieldIds: any[] = [], objectIds: any[] = []) => ({ fieldIds, objectIds });
const base = (doc: Doc, type: string) => ({
    _id: doc._id,
    environmentId: doc.environmentId,
    type,
    name: doc.name,
    description: doc.description ?? '',
    parentId: null,
    createdAt: doc.createdAt ?? new Date(),
    updatedAt: doc.updatedAt ?? new Date()
});

// How each old collection becomes resources
const CONVERSIONS: Record<string, (doc: Doc) => Doc> = {
    applications: (doc) => ({
        ...base(doc, 'application'),
        version: doc.version ?? '',
        developer: doc.developer ?? '',
        hosting: doc.hosting ?? 'unknown',
        websiteUrl: doc.websiteUrl ?? '',
        information: {
            input: dataSection(ids(doc.inputInformationFields, 'informationFieldId'), ids(doc.inputInformationObjects, 'informationObjectId')),
            output: dataSection(ids(doc.outputInformationFields, 'informationFieldId'), ids(doc.outputInformationObjects, 'informationObjectId'))
        }
    }),
    databases: (doc) => ({ ...base(doc, 'database'), engine: doc.engine ?? '', information: {} }),
    filelocations: (doc) => ({ ...base(doc, 'fileLocation'), information: {} }),
    servers: (doc) => ({ ...base(doc, 'server'), ip: doc.ip ?? '', information: {} }),
    externals: (doc) => ({
        ...base(doc, 'external'),
        externalOrganisation: doc.externalOrganisation ?? '',
        owner: doc.owner ?? '',
        kind: doc.kind ?? 'unknown',
        information: {
            provides: dataSection(ids(doc.providedInformationFields, 'informationFieldId'), ids(doc.providedInformationObjects, 'informationObjectId')),
            receives: dataSection(ids(doc.receivedInformationFields, 'informationFieldId'), ids(doc.receivedInformationObjects, 'informationObjectId'))
        }
    }),
    components: (doc) => ({
        ...base(doc, doc.kind),
        parentId: doc.resourceId,
        ...(doc.kind === 'file' ? { fileType: doc.fileType ?? 'other' } : {}),
        information: doc.kind === 'script'
            ? {
                input: dataSection(doc.inputInformationFieldIds, doc.inputInformationObjectIds),
                output: dataSection(doc.outputInformationFieldIds, doc.outputInformationObjectIds)
            }
            : { contains: dataSection(doc.informationFieldIds, doc.kind === 'table' ? [] : doc.informationObjectIds) }
    })
};

async function migrate(confirm: boolean) {
    const db = mongoose.connection.db!;
    const resources = db.collection('resources');
    const existing = new Set((await resources.find({}, { projection: { _id: 1 } }).toArray()).map((doc) => doc._id.toString()));

    const converted: Doc[] = [];
    for(const [name, convert] of Object.entries(CONVERSIONS)) {
        const docs = await db.collection(name).find().toArray();
        const toMove = docs.filter((doc) => !existing.has(doc._id.toString()));
        console.log(`  ${name}: ${toMove.length} to move${docs.length !== toMove.length ? ` (${docs.length - toMove.length} already moved)` : ''}`);
        converted.push(...toMove.map(convert));
    }

    // What a server held gets the server as its parent
    const servers = await db.collection('servers').find().toArray();
    let parents = 0;
    for(const server of servers) {
        for(const entityId of server.entityIds ?? []) {
            const resource = converted.find((doc) => doc._id.toString() === entityId.toString());
            if(resource) {
                resource.parentId = server._id;
                parents++;
            }
        }
    }
    console.log(`  resources inside a server: ${parents}`);

    if(!confirm) {
        console.log('\nNothing was changed (dry run): add confirm to move them.');
        return;
    }
    if(converted.length) await resources.insertMany(converted);
    console.log(`\nMoved ${converted.length} resource(s). The old collections are still there.`);
}

async function main() {
    if(!process.env.MONGO_URI) throw new Error('MONGO_URI is missing in .env');
    await mongoose.connect(process.env.MONGO_URI);
    try {
        const confirm = process.argv.slice(2).some((arg) => arg === 'confirm' || arg === '--confirm');
        console.log(confirm ? 'Moving:' : 'Would move (dry run):');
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
