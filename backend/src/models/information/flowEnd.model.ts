import { Schema, Types } from 'mongoose';
import { DATA_SECTION_NAMES, DataSection } from '../../types/resource.type';

export interface IFlowEnd {
    resourceId: Types.ObjectId;
    dataSection: DataSection;
    // The entry of the information itself, also when that is in an object
    entryId: Types.ObjectId;
}

export const FlowEndSchema = new Schema<IFlowEnd>(
    {
        resourceId: {
            type: Schema.Types.ObjectId,
            required: true,
            index: true
        },
        dataSection: {
            type: Schema.Types.String,
            enum: DATA_SECTION_NAMES,
            required: true
        },
        entryId: {
            type: Schema.Types.ObjectId,
            required: true,
            index: true
        }
    },
    { _id: false }
);
