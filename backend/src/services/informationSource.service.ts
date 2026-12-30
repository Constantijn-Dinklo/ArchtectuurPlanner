import { UserJwtPayload } from "../middelware";
import InformationField from "../models/information/informationField.model";
import InformationObject from "../models/information/informationObject.models";
import { IInformationSource, SOURCE_METHODS, SOURCE_RESOURCE_TYPES, SourceMethod, SourceResourceType } from "../models/information/informationSource.model";
import { getSendingDataSections } from "../types/resource.type";
import { addToDataSection, findResource, getDataSectionsIds } from "./resource.service";

export type SourceTarget = { resourceId: string } | null;

async function resolveSource(user: UserJwtPayload, target: SourceTarget): Promise<IInformationSource | null> {
    if(!target) return null;

    const resource = await findResource(user, target.resourceId);
    if(!resource || !SOURCE_RESOURCE_TYPES.includes(resource.type as SourceResourceType)) {
        throw new Error("The source must be an application, external element, table or file");
    }
    return { resourceId: resource._id as any };
}

async function addSourceLocation(user: UserJwtPayload, source: IInformationSource, kind: 'field' | 'object', informationId: string) {
    const resourceId = source.resourceId.toString();
    const resource = await findResource(user, resourceId);
    const dataSection = resource && getSendingDataSections(resource.type)[0];
    if(!resource || !dataSection || getDataSectionsIds(resource, [dataSection], kind).includes(informationId)) return;
    await addToDataSection(user, resourceId, dataSection, kind, informationId);
}

export async function setInformationFieldSource(user: UserJwtPayload, informationFieldId: string, target: SourceTarget) {
    const source = await resolveSource(user, target);
    const informationField = await InformationField.findOneAndUpdate(
        { _id: informationFieldId, environmentId: user.environmentId },
        { $set: { source } },
        { returnDocument: 'after' }
    );
    if(!informationField) throw new Error("Information field not found");
    if(source) await addSourceLocation(user, source, 'field', informationFieldId);
    return informationField;
}

export async function setInformationObjectSource(user: UserJwtPayload, informationObjectId: string, target: SourceTarget) {
    const source = await resolveSource(user, target);
    const informationObject = await InformationObject.findOneAndUpdate(
        { _id: informationObjectId, environmentId: user.environmentId },
        { $set: { source } },
        { returnDocument: 'after' }
    );
    if(!informationObject) throw new Error("Information object not found");
    if(source) await addSourceLocation(user, source, 'object', informationObjectId);
    return informationObject;
}

function checkSourceMethod(sourceMethod: SourceMethod | null) {
    if(sourceMethod !== null && !SOURCE_METHODS.includes(sourceMethod)) throw new Error("Unknown source method");
}

export async function setInformationFieldSourceMethod(user: UserJwtPayload, informationFieldId: string, sourceMethod: SourceMethod | null) {
    checkSourceMethod(sourceMethod);
    const informationField = await InformationField.findOneAndUpdate(
        { _id: informationFieldId, environmentId: user.environmentId },
        { $set: { sourceMethod } },
        { returnDocument: 'after' }
    );
    if(!informationField) throw new Error("Information field not found");
    return informationField;
}

export async function setInformationObjectSourceMethod(user: UserJwtPayload, informationObjectId: string, sourceMethod: SourceMethod | null) {
    checkSourceMethod(sourceMethod);
    const informationObject = await InformationObject.findOneAndUpdate(
        { _id: informationObjectId, environmentId: user.environmentId },
        { $set: { sourceMethod } },
        { returnDocument: 'after' }
    );
    if(!informationObject) throw new Error("Information object not found");
    return informationObject;
}
