import { Schema, Types } from 'mongoose';

export const SOURCE_RESOURCE_TYPES = ['application', 'table', 'file', 'external'] as const;
export type SourceResourceType = typeof SOURCE_RESOURCE_TYPES[number];

export const SOURCE_METHODS = ['input', 'computed', 'imported', 'generated', 'other'] as const;
export type SourceMethod = typeof SOURCE_METHODS[number];

export interface IInformationSource {
    // Where the information originates, not where a flow starts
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
