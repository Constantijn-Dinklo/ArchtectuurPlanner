import mongoose, { Model, Schema, Types } from 'mongoose';
import { FlowEndSchema, IFlowEnd } from './flowEnd.model';
import { Kind, KINDS } from '../../types/information.type';

export interface IInformationFlow {
    environmentId: Types.ObjectId;
    kind: Kind;
    // The field or the object, depending on the kind
    informationId: Types.ObjectId;
    sourceInformationSection: IFlowEnd;
    targetInformationSection: IFlowEnd;

    // Null inside one resource, and from an application to its own endpoint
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
        sourceInformationSection: {
            type: FlowEndSchema,
            required: true
        },
        targetInformationSection: {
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

InformationFlowSchema.index({ environmentId: 1, informationId: 1 });

const InformationFlow: Model<IInformationFlow> = mongoose.model<IInformationFlow>('InformationFlow', InformationFlowSchema);

export default InformationFlow;
