import { Schema, Types } from 'mongoose';
import { DATA_SECTION_NAMES, DataSection } from '../../types/resource.type';

// One end of a flow: a data section of a resource, e.g. { resourceId: <an application>, dataSection: 'output' }.
// A flow inside one resource has the same resource on both ends, with two different data sections
export interface IFlowEnd {
    resourceId: Types.ObjectId;
    dataSection: DataSection;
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
        }
    },
    { _id: false }
);
