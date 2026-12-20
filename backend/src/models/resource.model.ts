import { Kind, KINDS } from '../types/information.type';
import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { RESOURCE_TYPE_NAMES, RESOURCE_TYPES, ResourceType, DataSection, DATA_SECTION_NAMES, getDataSectionNames } from '../types/resource.type';

// One collection for every resource, with a schema per type for the fields only that type has (discriminators, like
// connections). What a type can do is in the type table (types/resource.type.ts), not here

export const APPLICATION_HOSTINGS = ['unknown', 'saas', 'onPremise'] as const;
export type ApplicationHosting = typeof APPLICATION_HOSTINGS[number];

export const EXTERNAL_KINDS = ['unknown', 'system', 'database', 'file', 'organisation'] as const;
export type ExternalKind = typeof EXTERNAL_KINDS[number];

export const FILE_TYPES = ['excel', 'csv', 'word', 'pdf', 'other'] as const;
export type FileType = typeof FILE_TYPES[number];

export const ENDPOINT_TYPES = ['dashboard', 'map', 'download', 'report', 'screen', 'other'] as const;
export type EndpointType = typeof ENDPOINT_TYPES[number];

// One field or object in a data section, or in what an api carries. The same information can be in a data section more than once, each time as an
// entry of its own: flows go from entry to entry
export interface IEntry {
    entryId: Types.ObjectId;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: Types.ObjectId;
    // The entry of the object it is in, in the same data section; null when it is loose
    parentEntryId: Types.ObjectId | null;
}

export const EntrySchema = new Schema<IEntry>(
    {
        entryId: { type: Schema.Types.ObjectId, required: true },
        kind: { type: Schema.Types.String, enum: KINDS, required: true },
        informationId: { type: Schema.Types.ObjectId, required: true },
        parentEntryId: { type: Schema.Types.ObjectId, default: null }
    },
    { _id: false }
);

export interface IResource extends Document {
    environmentId: Types.ObjectId;
    type: ResourceType;
    name: string;
    description: string;
    // The resource it is inside of: the server of an application, the application of a script, the database of a
    // table. null when it is on its own
    parentId: Types.ObjectId | null;
    // Only the data sections of its type are there, each with its entries in the order they were added
    information: Partial<Record<DataSection, IEntry[]>>;
}

const ResourceSchema = new Schema<IResource>({
    environmentId: {
        type: Schema.Types.ObjectId,
        ref: 'Environment',
        required: true,
        index: true
    },
    name: {
        type: Schema.Types.String,
        required: true
    },
    description: {
        type: Schema.Types.String,
        default: ''
    },
    parentId: {
        type: Schema.Types.ObjectId,
        default: null,
        index: true
    },
    information: new Schema(
        Object.fromEntries(DATA_SECTION_NAMES.map((dataSection) => [dataSection, { type: [EntrySchema], default: undefined }])),
        { _id: false }
    )
},
{
    discriminatorKey: 'type',
    timestamps: true,
    toJSON: {
        virtuals: true,

        transform(_, ret: any) {
            ret.id = ret._id.toString()

            delete ret._id
            delete ret.__v

            delete ret.environmentId
            delete ret.createdAt
            delete ret.updatedAt

            return ret
        },
    }
});

const Resource: Model<IResource> = mongoose.model<IResource>('Resource', ResourceSchema);

// The fields only one type has, and which of its fields can be changed
const TYPE_SCHEMAS: Record<ResourceType, Schema> = {
    server: new Schema({
        ip: { type: Schema.Types.String, default: '' }
    }),
    application: new Schema({
        version: { type: Schema.Types.String, default: '' },
        // The organisation that develops the application
        developer: { type: Schema.Types.String, default: '' },
        // Whether the application is used as a service (SaaS) or runs on our own servers (on-premise)
        hosting: { type: Schema.Types.String, enum: APPLICATION_HOSTINGS, default: 'unknown' },
        // For a SaaS application: where it can be found
        websiteUrl: { type: Schema.Types.String, default: '' }
    }),
    database: new Schema({
        engine: { type: Schema.Types.String, default: '' }
    }),
    fileLocation: new Schema({}),
    external: new Schema({
        // The organisation the external element belongs to, e.g. "Belastingdienst", and who owns it there
        externalOrganisation: { type: Schema.Types.String, default: '' },
        owner: { type: Schema.Types.String, default: '' },
        // A hint of what the external element is, when known
        kind: { type: Schema.Types.String, enum: EXTERNAL_KINDS, default: 'unknown' }
    }),
    script: new Schema({}),
    file: new Schema({
        fileType: { type: Schema.Types.String, enum: FILE_TYPES, default: 'other' }
    }),
    table: new Schema({}),
    endpoint: new Schema({
        endpointType: { type: Schema.Types.String, enum: ENDPOINT_TYPES, default: 'other' }
    })
};

// The fields of a type that a request can change, besides the name and description
export const EDITABLE_FIELDS: Record<ResourceType, string[]> = {
    server: ['ip'],
    application: ['version', 'developer', 'hosting', 'websiteUrl'],
    database: ['engine'],
    fileLocation: [],
    external: ['externalOrganisation', 'owner', 'kind'],
    script: [],
    file: ['fileType'],
    table: [],
    endpoint: ['endpointType']
};

// A model per type; every type is registered, so the type is always checked
export const RESOURCE_MODELS = Object.fromEntries(
    RESOURCE_TYPE_NAMES.map((type) => [type, Resource.discriminator(`Resource_${type}`, TYPE_SCHEMAS[type], type)])
) as unknown as Record<ResourceType, Model<IResource>>;

// The empty data sections a new resource of this type starts with
export function getEmptyDataSections(type: ResourceType) {
    return Object.fromEntries(getDataSectionNames(type).map((dataSection) => [dataSection, []]));
}

export default Resource;
