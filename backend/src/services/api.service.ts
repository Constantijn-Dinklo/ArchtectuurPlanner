import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import Api, { IApi } from "../models/api.model";
import { IEntry } from "../models/resource.model";
import { Kind } from "../types/information.type";
import { describeType, getSendingDataSections } from "../types/resource.type";
import { findByPath, findResource, getChildEntries, getEntries, getEntriesWithin, getPathOf, InformationPath, isEntryOf } from "./resource.service";
import { removeFlowsNotAllowed } from "./informationFlow.service";
import { getApiConnections } from "./connection.service";

// What an api says goes through it, as entries of its own: fields and objects, with in an object the parts of it the
// api carries. They are a copy of what its owner had when they were added. After that they only change by hand: what
// the owner gets later is not in the api yet, and what the owner no longer has stays, with a warning in the frontend.
// "Comes from" through an api is by hand as well: people chose the api, so what the owner gets then is added to it
// (carryCopiedEntries).
// A flow through one of the connections of the api is only for information the api carries (informationFlow.service)

type User = Pick<UserJwtPayload, 'environmentId'>;

async function getExistingApi(user: User, apiId: string) {
    const api = await Api.findOne({ _id: apiId, environmentId: user.environmentId });
    if(!api) throw new Error("Api not found");
    return api;
}

// Whether the api carries the information at the end of the path, in the objects it goes along with
export async function getApiCarries(user: User, apiId: string) {
    const api = await Api.findOne({ _id: apiId, environmentId: user.environmentId });
    const entries = api ? [...api.information] : [];
    return (path: InformationPath) => findByPath(entries, path).length > 0;
}

// An api belongs to an application or to an external element (its ownerId). Only what the
// owner sends on can be added to it: what is in its sending data sections (the output of an application, what an
// external element provides), loose or in an object there
async function getSendable(user: User, api: IApi) {
    const owner = await findResource(user, api.ownerId.toString());
    if(!owner) throw new Error("Owner of the api not found");
    return {
        entries: getSendingDataSections(owner.type).flatMap((dataSection) => getEntries(owner, dataSection)),
        description: `what ${describeType(owner.type)} sends on`
    };
}

// The information as new entries, with what is in it at the owner, except what is left out. What the owner has more
// than once is in the api once
function copyEntries(sendable: IEntry[], same: IEntry[], parentEntryId: Types.ObjectId | null, leaveOut: string[]): IEntry[] {
    const [first] = same;
    if(!first) return [];
    const copy: IEntry = { entryId: new Types.ObjectId(), kind: first.kind, informationId: first.informationId, parentEntryId };
    const byInformation = new Map<string, IEntry[]>();
    for(const child of same.flatMap((entry) => getChildEntries(sendable, entry.entryId.toString())).filter((entry) => !leaveOut.includes(entry.entryId.toString()))) {
        const id = child.informationId.toString();
        byInformation.set(id, [...byInformation.get(id) ?? [], child]);
    }
    return [copy, ...[...byInformation.values()].flatMap((children) => copyEntries(sendable, children, copy.entryId, leaveOut))];
}

// Adds what the owner sends on to the api, an object with everything in it there. parentEntryId: the object in the api
// it goes in; it has to be in that object at the owner as well. leaveOut: entries of the owner in it that are not added
export async function addApiInformation(user: User, apiId: string, kind: Kind, informationId: string, parentEntryId: string | null, leaveOut: string[] = []) {
    const api = await getExistingApi(user, apiId);
    const entries = [...api.information];
    const parent = parentEntryId ? entries.find((entry) => entry.entryId.toString() === parentEntryId) : undefined;
    if(parentEntryId && parent?.kind !== 'object') throw new Error("The object is no longer in the api");
    if(getChildEntries(entries, parentEntryId).some((entry) => isEntryOf(entry, kind, informationId))) return api;

    const sendable = await getSendable(user, api);
    const same = findByPath(sendable.entries, [...parent ? getPathOf(entries, parent) : [], { kind, informationId }]);
    if(!same.length) throw new Error(`Only ${sendable.description} can be sent through its api`);

    return Api.findOneAndUpdate(
        { _id: apiId, environmentId: user.environmentId },
        { $push: { information: { $each: copyEntries(sendable.entries, same, parent?.entryId ?? null, leaveOut) } } },
        { returnDocument: 'after' }
    );
}

// Entries the owner just got (by "comes from") go into the api as well, exactly these: the first one in the object at
// the path in the api (loose without one), the others in the copies of the ones before them. What the api already
// carries there stays as it is. Returns the entry ids it added, to take them out again when the rest fails
export async function carryCopiedEntries(user: User, apiId: string, objectPath: InformationPath, copied: IEntry[]) {
    const entries = [...(await getExistingApi(user, apiId)).information];
    const [object] = objectPath.length ? findByPath(entries, objectPath) : [];
    if(objectPath.length && !object) throw new Error("The object it goes in is not in the api");

    const apiEntryIds = new Map<string, Types.ObjectId>();
    const added: IEntry[] = [];
    for(const entry of copied) {
        const parentEntryId = entry === copied[0] ? object?.entryId ?? null : apiEntryIds.get(entry.parentEntryId!.toString())!;
        const existing = getChildEntries(entries, parentEntryId?.toString() ?? null).find((candidate) => isEntryOf(candidate, entry.kind, entry.informationId.toString()));
        const carried = existing ?? { entryId: new Types.ObjectId(), kind: entry.kind, informationId: entry.informationId, parentEntryId };
        if(!existing) {
            entries.push(carried);
            added.push(carried);
        }
        apiEntryIds.set(entry.entryId.toString(), carried.entryId);
    }
    await Api.updateOne({ _id: apiId, environmentId: user.environmentId }, { $push: { information: { $each: added } } });
    return added.map((entry) => entry.entryId);
}

// Linking an entry again through the api, by hand: when the api does not carry the information at the end of the path
// yet, it is added in the object around it in the api (that object has to be carried already), with everything the
// owner has in it
export async function carryPath(user: User, apiId: string, path: InformationPath) {
    if((await getApiCarries(user, apiId))(path)) return;
    const entries = [...(await getExistingApi(user, apiId)).information];
    const objectPath = path.slice(0, -1);
    const [object] = objectPath.length ? findByPath(entries, objectPath) : [];
    if(objectPath.length && !object) throw new Error("The object it goes in is not in the api");
    const { kind, informationId } = path[path.length - 1]!;
    await addApiInformation(user, apiId, kind, informationId, object?.entryId.toString() ?? null);
}

// Takes out entries that were just added (carryCopiedEntries), without touching the flows
export async function removeCarriedEntries(user: User, apiId: string, entryIds: Types.ObjectId[]) {
    await Api.updateOne({ _id: apiId, environmentId: user.environmentId }, { $pull: { information: { entryId: { $in: entryIds } } } });
}

// The api no longer carries it, an object with everything in it. Then it no longer goes through its connections either
export async function removeApiInformation(user: User, apiId: string, entryId: string) {
    const entries = [...(await getExistingApi(user, apiId)).information];
    const removed = entries.filter((entry) => entry.entryId.toString() === entryId).concat(getEntriesWithin(entries, entryId));
    const api = await Api.findOneAndUpdate(
        { _id: apiId, environmentId: user.environmentId },
        { $pull: { information: { entryId: { $in: removed.map((entry) => entry.entryId) } } } },
        { returnDocument: 'after' }
    );
    for(const connection of await getApiConnections(user, apiId)) await removeFlowsNotAllowed(user, connection);
    return api;
}
