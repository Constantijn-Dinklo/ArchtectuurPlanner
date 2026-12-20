import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { Kind, KINDS } from '../../types/information.type';
import { IInformationSource, InformationSourceSchema, SOURCE_METHODS, SourceMethod } from './informationSource.model';

// A field or another object in an object
export interface IObjectChild {
    kind: Kind;
    id: Types.ObjectId;
}

// id: false, because mongoose otherwise adds an id of its own that hides this one
const ObjectChildSchema = new Schema<IObjectChild>(
    {
        kind: { type: Schema.Types.String, enum: KINDS, required: true },
        id: { type: Schema.Types.ObjectId, required: true }
    },
    { _id: false, id: false }
);

export interface IInformationObject extends Document {
    environmentId: Types.ObjectId;
    objectName: string;
    // Everything it has been given anywhere. An object never contains itself, also not further down
    children: IObjectChild[];
    source: IInformationSource | null;
    sourceMethod: SourceMethod | null;
}

const InformationObjectSchema = new Schema<IInformationObject>({
    environmentId: {
        type: Schema.Types.ObjectId,
        ref: 'Environment',
        required: true,
        index: true
    },
    objectName: {
        type: Schema.Types.String,
        required: true,
    },
    children: {
        type: [ObjectChildSchema],
        default: []
    },
    source: {
        type: InformationSourceSchema,
        default: null
    },
    sourceMethod: {
        type: Schema.Types.String,
        enum: SOURCE_METHODS,
        default: null
    }
},
{
    timestamps: true,
    toJSON:  {
        virtuals: true,

        transform(_, ret: any) {
            ret.id = ret._id.toString()
            // Information created before sources existed has no source yet
            ret.source = ret.source ?? null
            ret.sourceMethod = ret.sourceMethod ?? null

            delete ret._id
            delete ret.__v

            delete ret.environmentId
            delete ret.createdAt
            delete ret.updatedAt

            return ret
        },
    }
});

const InformationObject: Model<IInformationObject> = mongoose.model<IInformationObject>('InformationObject', InformationObjectSchema);

export default InformationObject;