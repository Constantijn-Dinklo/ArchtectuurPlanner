import { Kind, KINDS } from '../types/information.type';
import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { RESOURCE_TYPE_NAMES, RESOURCE_TYPES, ResourceType, DataSection, DATA_SECTION_NAMES, getDataSectionNames } from '../types/resource.type';

export const APPLICATION_HOSTINGS = ['unknown', 'saas', 'onPremise'] as const;
export type ApplicationHosting = typeof APPLICATION_HOSTINGS[number];

export const EXTERNAL_KINDS = ['unknown', 'system', 'database', 'file', 'organisation'] as const;
export type ExternalKind = typeof EXTERNAL_KINDS[number];

export const FILE_TYPES = ['excel', 'csv', 'word', 'pdf', 'other'] as const;
export type FileType = typeof FILE_TYPES[number];

export const ENDPOINT_TYPES = ['dashboard', 'map', 'download', 'report', 'screen', 'other'] as const;
export type EndpointType = typeof ENDPOINT_TYPES[number];

export interface IEntry {
    entryId: Types.ObjectId;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: Types.ObjectId;
    // The entry of the object it is in, or null when it is loose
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
    // The resource it is inside of, or null when it is on its own
    parentId: Types.ObjectId | null;
    // Only has the data sections of its type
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

// Also the types without fields of their own: a type without a schema here is not accepted
const TYPE_SCHEMAS: Record<ResourceType, Schema> = {
    server: new Schema({
        ip: { type: Schema.Types.String, default: '' }
    }),
    application: new Schema({
        version: { type: Schema.Types.String, default: '' },
        developer: { type: Schema.Types.String, default: '' },
        hosting: { type: Schema.Types.String, enum: APPLICATION_HOSTINGS, default: 'unknown' },
        websiteUrl: { type: Schema.Types.String, default: '' }
    }),
    database: new Schema({
        engine: { type: Schema.Types.String, default: '' }
    }),
    fileLocation: new Schema({}),
    external: new Schema({
        externalOrganisation: { type: Schema.Types.String, default: '' },
        owner: { type: Schema.Types.String, default: '' },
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

export const RESOURCE_MODELS = Object.fromEntries(
    RESOURCE_TYPE_NAMES.map((type) => [type, Resource.discriminator(`Resource_${type}`, TYPE_SCHEMAS[type], type)])
) as unknown as Record<ResourceType, Model<IResource>>;

export function getEmptyDataSections(type: ResourceType) {
    return Object.fromEntries(getDataSectionNames(type).map((dataSection) => [dataSection, []]));
}

export default Resource;
