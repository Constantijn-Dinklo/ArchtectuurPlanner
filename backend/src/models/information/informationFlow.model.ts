import mongoose, { Model, Schema, Types } from 'mongoose';
import { FlowEndSchema, IFlowEnd } from './flowEnd.model';
import { Kind, KINDS } from '../../types/information.type';

// One piece of information, a field or an object, that goes from one data section to another
export interface IInformationFlow {
    environmentId: Types.ObjectId;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: Types.ObjectId;
    // Where it goes from and to: a data section of a resource on each end
    source: IFlowEnd;
    target: IFlowEnd;

    // The connection the information travels through from the source to the target.
    // Only a flow inside one resource (from its input to its output) has none
    connectionId: Types.ObjectId | null;
}

const InformationFlowSchema = new Schema<IInformationFlow>(
    {
        environmentId: {
            type: Schema.Types.ObjectId,
            ref: 'Environment',
            required: true,
            index: true
        },
        kind: {
            type: Schema.Types.String,
            enum: KINDS,
            required: true
        },
        informationId: {
            type: Schema.Types.ObjectId,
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

// The route of one piece of information
InformationFlowSchema.index({ environmentId: 1, informationId: 1 });

const InformationFlow: Model<IInformationFlow> = mongoose.model<IInformationFlow>('InformationFlow', InformationFlowSchema);

export default InformationFlow;
