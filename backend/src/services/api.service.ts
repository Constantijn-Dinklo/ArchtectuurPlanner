import { UserJwtPayload } from "../middelware";
import Api from "../models/api.model";
import { IResource } from "../models/resource.model";
import { describeType, getSendingDataSections } from "../types/resource.type";
import { findResource, getDataSectionsIds } from "./resource.service";
import { removeFlowsNotAllowed } from "./informationFlow.service";
import { getApiConnections } from "./connection.service";
import { getContainingObjectIds, getObjectContents } from "./resourceObject.service";

type User = Pick<UserJwtPayload, 'environmentId'>;

// What an api says goes through it: its fields, its objects and everything in those objects. A flow through one of
// its connections is only for this information (checked in informationFlow.service)
export interface CarriedInformation {
    fieldIds: Set<string>;
    objectIds: Set<string>;
}

export async function getCarriedInformation(user: User, apiId: string): Promise<CarriedInformation | undefined> {
    const api = await Api.findOne({ _id: apiId, environmentId: user.environmentId });
    if(!api) return undefined;
    const contents = await getObjectContents(user, api.informationObjectIds.map((id) => id.toString()));
    return {
        fieldIds: new Set([...api.informationFieldIds.map((id) => id.toString()), ...contents.fieldIds]),
        objectIds: contents.objectIds
    };
}

export function carries(carried: CarriedInformation, kind: 'field' | 'object', informationId: string) {
    return (kind === 'field' ? carried.fieldIds : carried.objectIds).has(informationId);
}

// What the api no longer carries no longer goes through its connections
async function removeApiFlowsNotCarried(user: User, apiId: string) {
    for(const connection of await getApiConnections(user, apiId)) await removeFlowsNotAllowed(user, connection);
}

// An api belongs to an application or to an external element (its applicationId is the id of the owner). Only what
// the owner sends on can be sent through the api: what is in its sending data sections (the output of an application, what an
// external element provides), loose or in an object there
function getSendableInformation(owner: IResource) {
    const dataSections = getSendingDataSections(owner.type);
    return {
        fieldIds: new Set(getDataSectionsIds(owner, dataSections, 'field')),
        objectIds: new Set(getDataSectionsIds(owner, dataSections, 'object'))
    };
}

async function getApiSendableInformation(user: User, apiId: string) {
    const api = await Api.findOne({ _id: apiId, environmentId: user.environmentId });
    if(!api) throw new Error("Api not found");
    const owner = api.applicationId ? await findResource(user, api.applicationId.toString()) : null;
    if(!owner) throw new Error("Owner of the api not found");
    return {
        ...getSendableInformation(owner),
        ownerDescription: `what ${describeType(owner.type)} sends on`
    };
}

// What an api carries is only changed by hand: it stays on the api when its owner no longer sends it on, with a warning
// in the frontend. What left the definition of an object is different: the apis that carry the object, or an object it is
// in, no longer carry it
export async function removeApiFlowsOfInformationObject(user: User, informationObjectId: string) {
    const apis = await Api.find({ environmentId: user.environmentId, informationObjectIds: { $in: await getContainingObjectIds(user, informationObjectId) } });
    for(const api of apis) await removeApiFlowsNotCarried(user, api._id.toString());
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
    await removeApiFlowsNotCarried(user, apiId);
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
    await removeApiFlowsNotCarried(user, apiId);
    return api;
}
