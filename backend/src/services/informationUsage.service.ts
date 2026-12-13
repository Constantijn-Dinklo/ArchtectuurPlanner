import { UserJwtPayload } from "../middelware";
import Api from "../models/api.model";
import Endpoint from "../models/endpoint.model";
import InformationField from "../models/information/informationField.model";
import InformationObject from "../models/information/informationObject.models";
import FieldFlow from "../models/information/fieldFlow.model";
import ObjectFlow from "../models/information/objectFlow.model";
import Resource from "../models/resource.model";
import { RESOURCE_TYPES, DATA_SECTION_NAMES } from "../types/resource.type";

type Kind = 'field' | 'object';

// Everything that still uses a piece of information, as text for the user. Information can only be deleted when this
// is empty: besides its flows it can be held without a flow, and those places need the information to exist
export async function getInformationUsage(user: UserJwtPayload, kind: Kind, informationId: string) {
    const type = kind === 'field' ? 'Field' : 'Object';
    const idsKey = `information${type}Ids`;
    const environmentId = user.environmentId;

    const has = (...paths: string[]): any => ({ environmentId, $or: paths.map((path) => ({ [path]: informationId })) });
    const usage: string[] = [];

    const flows = kind === 'field'
        ? await FieldFlow.countDocuments({ environmentId, informationFieldId: informationId })
        : await ObjectFlow.countDocuments({ environmentId, informationObjectId: informationId });
    if(flows) usage.push(`${flows} ${flows === 1 ? 'flow' : 'flows'}`);

    const resources = await Resource.find(has(...DATA_SECTION_NAMES.map((dataSection) => `information.${dataSection}.${kind}Ids`)));
    usage.push(...resources.map((resource) => `${RESOURCE_TYPES[resource.type].label} ${resource.name}`));

    const endpoints = await Endpoint.find(has(idsKey));
    usage.push(...endpoints.map((endpoint) => `Endpoint ${endpoint.name}`));

    const apis = await Api.find(has(idsKey));
    usage.push(...apis.map((api) => `API ${api.url}`));

    if(kind === 'field') {
        const objects = await InformationObject.find(has('informationFieldIds'));
        usage.push(...objects.map((object) => `Object ${object.objectName}`));
    }

    return usage;
}

export async function deleteInformation(user: UserJwtPayload, kind: Kind, informationId: string) {
    const usage = await getInformationUsage(user, kind, informationId);
    if(usage.length) throw new Error(`This is still used: ${usage.join(', ')}`);

    const filter = { _id: informationId, environmentId: user.environmentId };
    const deleted = kind === 'field'
        ? await InformationField.findOneAndDelete(filter)
        : await InformationObject.findOneAndDelete(filter);
    if(!deleted) throw new Error(`Information ${kind} not found`);
    return { id: informationId };
}
