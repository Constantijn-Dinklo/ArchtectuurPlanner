import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { EntrySchema, IEntry } from './resource.model';

export interface IApi extends Document {
    environmentId: Types.ObjectId;
    // The application or external element that publishes it
    ownerId: Types.ObjectId;
    
    url: string;
    hasAuthentication: boolean;

    // What is sent through this api, as entries of its own (api.service)
    information: IEntry[];
}

const ApiSchema = new Schema<IApi>({
    environmentId: {
        type: Schema.Types.ObjectId,
        ref: 'Environment',
        required: true,
        index: true
    },
    ownerId: {
        type: Schema.Types.ObjectId,
        required: true,
        ref: 'Resource'
    },
    url: {
        type: Schema.Types.String,
        required: true,
    },
    hasAuthentication: {
        type: Schema.Types.Boolean,
        default: false
    },
    information: {
        type: [EntrySchema],
        default: []
    }
},
{
    timestamps: true,
    toJSON:  {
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

const Api: Model<IApi> = mongoose.model<IApi>('Api', ApiSchema);

export default Api;