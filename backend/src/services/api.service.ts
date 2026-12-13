import { UserJwtPayload } from "../middelware";
import Api from "../models/api.model";
import { IResource } from "../models/resource.model";
import InformationObject from "../models/information/informationObject.models";
import { describeType, getSendingDataSections } from "../types/resource.type";
import { findResource, findSendersOf, getDataSectionsIds } from "./resource.service";

type User = Pick<UserJwtPayload, 'environmentId'>;

// An api belongs to an application or to an external element (its applicationId is the id of the owner). Only what
// the owner sends on can be sent through the api: what is in its sending data sections (the output of an application, what an
// external element provides), and the fields inside those objects
export async function getSendableInformation(user: User, owner: IResource) {
    const dataSections = getSendingDataSections(owner.type);
    const objectIds = getDataSectionsIds(owner, dataSections, 'object');
    const objects = await InformationObject.find({ _id: { $in: objectIds }, environmentId: user.environmentId });
    return {
        fieldIds: new Set([
            ...getDataSectionsIds(owner, dataSections, 'field'),
            ...objects.flatMap((object) => object.informationFieldIds.map((fieldId) => fieldId.toString()))
        ]),
        objectIds: new Set(objectIds)
    };
}

async function getApiSendableInformation(user: User, apiId: string) {
    const api = await Api.findOne({ _id: apiId, environmentId: user.environmentId });
    if(!api) throw new Error("Api not found");
    const owner = api.applicationId ? await findResource(user, api.applicationId.toString()) : null;
    if(!owner) throw new Error("Owner of the api not found");
    return {
        ...await getSendableInformation(user, owner),
        ownerDescription: `what ${describeType(owner.type)} sends on`
    };
}

// Removes everything from the apis of the resource that it can no longer send
export async function cleanupResourceApis(user: User, resourceId: string) {
    const owner = await findResource(user, resourceId);
    if(!owner) return;
    const apis = await Api.find({ environmentId: user.environmentId, applicationId: resourceId });
    if(!apis.length) return;

    const sendable = await getSendableInformation(user, owner);
    for(const api of apis) {
        await Api.updateOne(
            { _id: api._id },
            {
                $pull: {
                    informationFieldIds: { $in: api.informationFieldIds.filter((fieldId) => !sendable.fieldIds.has(fieldId.toString())) },
                    informationObjectIds: { $in: api.informationObjectIds.filter((objectId) => !sendable.objectIds.has(objectId.toString())) }
                }
            }
        );
    }
}

// An InformationObject changed, so every resource that sends it on might no longer be able to send some fields
export async function cleanupApisForInformationObject(user: User, informationObjectId: string) {
    for(const sender of await findSendersOf(user, 'object', informationObjectId)) {
        await cleanupResourceApis(user, sender._id.toString());
    }
}

export async function addApiInformationField(user: UserJwtPayload, apiId: string, informationFieldId: string) {
    const sendable = await getApiSendableInformation(user, apiId);
    if(!sendable.fieldIds.has(informationFieldId)) {
        throw new Error(`Only ${sendable.ownerDescription} can be sent through its api`);
    }

    return await Api.findOneAndUpdate(
        {
            _id: apiId,
            environmentId: user.environmentId
        },
        {
            $addToSet: { informationFieldIds: informationFieldId }
        },
        {
            returnDocument: 'after'
        }
    );
}

export async function removeApiInformationField(user: UserJwtPayload, apiId: string, informationFieldId: string) {
    const api = await Api.findOneAndUpdate(
        {
            _id: apiId,
            environmentId: user.environmentId
        },
        {
            $pull: { informationFieldIds: informationFieldId }
        },
        {
            returnDocument: 'after'
        }
    );
    if(!api) {
        throw new Error("Api not found");
    }
    return api;
}

export async function addApiInformationObject(user: UserJwtPayload, apiId: string, informationObjectId: string) {
    const sendable = await getApiSendableInformation(user, apiId);
    if(!sendable.objectIds.has(informationObjectId)) {
        throw new Error(`Only ${sendable.ownerDescription} can be sent through its api`);
    }

    return await Api.findOneAndUpdate(
        {
            _id: apiId,
            environmentId: user.environmentId
        },
        {
            $addToSet: { informationObjectIds: informationObjectId }
        },
        {
            returnDocument: 'after'
        }
    );
}

export async function removeApiInformationObject(user: UserJwtPayload, apiId: string, informationObjectId: string) {
    const api = await Api.findOneAndUpdate(
        {
            _id: apiId,
            environmentId: user.environmentId
        },
        {
            $pull: { informationObjectIds: informationObjectId }
        },
        {
            returnDocument: 'after'
        }
    );
    if(!api) {
        throw new Error("Api not found");
    }
    return api;
}
