import { Schema, Types } from 'mongoose';

// Only what information lives in can be a source
export const SOURCE_RESOURCE_TYPES = ['application', 'table', 'file', 'external'] as const;
export type SourceResourceType = typeof SOURCE_RESOURCE_TYPES[number];

// How a piece of information comes into being at its source
export const SOURCE_METHODS = ['input', 'computed', 'imported', 'generated', 'other'] as const;
export type SourceMethod = typeof SOURCE_METHODS[number];

// The resource an InformationField or InformationObject originates from. Every piece of information has at
// most one source, and it is never set automatically: the user decides where the information comes from.
// Information without a source is allowed, but is shown with a warning. Its type is looked up from the resource.
export interface IInformationSource {
    resourceId: Types.ObjectId;
}

export const InformationSourceSchema = new Schema<IInformationSource>(
    {
        resourceId: {
            type: Schema.Types.ObjectId,
            required: true
        }
    },
    {
        _id: false,
        id: false
    }
);
