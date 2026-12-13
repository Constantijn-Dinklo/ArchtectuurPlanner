import mongoose, { Model, Schema, Types } from 'mongoose';
import { FlowEndSchema, IFlowEnd } from './flowEnd.model';


export interface IObjectFlow {
    environmentId: Types.ObjectId;
    informationObjectId: Types.ObjectId;
    // Where it goes from and to: a data section of a resource on each end
    source: IFlowEnd;
    target: IFlowEnd;

    // The connection the information travels through from the source to the target.
    // Only a flow inside one resource (from its input to its output) has none
    connectionId: Types.ObjectId | null;
}

export const ObjectFlowSchema = new Schema<IObjectFlow>(
    {
        environmentId: {
            type: Schema.Types.ObjectId,
            ref: 'Environment',
            required: true,
            index: true
        },
        informationObjectId: {
            type: Schema.Types.ObjectId,
            ref: 'InformationObject',
            required: true
        },
        source: {
            type: FlowEndSchema,
            required: true
        },
        target: {
            type: FlowEndSchema,
            required: true
        },
        connectionId: {
            type: Schema.Types.ObjectId,
            ref: 'Connection',
            default: null,
            index: true
        },
    },
    {
        timestamps: true,
        toJSON:  {
            virtuals: true,

            transform(_, ret: any) {
                ret.id = ret._id.toString()

                delete ret._id
                delete ret.__v

                delete ret.createdAt
                delete ret.updatedAt

                return ret
            },
        }
    }
);

const ObjectFlow: Model<IObjectFlow> = mongoose.model<IObjectFlow>('ObjectFlow', ObjectFlowSchema);

export default ObjectFlow;
