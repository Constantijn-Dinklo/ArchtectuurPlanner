import { UserJwtPayload } from "../middelware";
import InformationField from "../models/information/informationField.model";
import InformationObject from "../models/information/informationObject.models";
import { IInformationSource, SOURCE_METHODS, SOURCE_RESOURCE_TYPES, SourceMethod, SourceResourceType } from "../models/information/informationSource.model";
import { getSendingDataSections } from "../types/resource.type";
import { addToDataSection, findResource, getDataSectionsIds } from "./resource.service";

// What the client picks as a source: a resource, or a file in a file location. null removes the source
export type SourceTarget = { resourceId: string, componentId?: string | null } | null;

// Information lives in the resources that hold information. The type is looked up here, so the client only says which
// one it is. A database or file location has that through its tables and files.
// Until the source is only an id, a file is stored as its file location plus the file as componentId
async function resolveSource(user: UserJwtPayload, target: SourceTarget): Promise<IInformationSource | null> {
    if(!target) return null;

    const resource = await findResource(user, target.componentId ?? target.resourceId);
    if(resource?.type === 'file') {
        return { resourceId: resource.parentId as any, resourceType: 'fileLocation', componentId: resource._id as any };
    }
    if(!resource || !SOURCE_RESOURCE_TYPES.includes(resource.type as SourceResourceType)) {
        throw new Error("The source must be an application, external element, table or file");
    }
    return { resourceId: resource._id as any, resourceType: resource.type as SourceResourceType, componentId: null };
}

// The source is a place the information lives, so it gets the information, in the first data section of its type that sends it
// on: an application outputs it, an external element provides it, a table has a column for it and a file contains it.
// What is already there, also in an object, stays as it is, and a place keeps the information when the source changes later
async function addSourceLocation(user: UserJwtPayload, source: IInformationSource, kind: 'field' | 'object', informationId: string) {
    const resourceId = (source.componentId ?? source.resourceId).toString();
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

// null removes the method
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
