import { Types } from "mongoose";
import { UserJwtPayload } from "../middelware";
import InformationObject, { IInformationObject } from "../models/information/informationObject.models";
import InformationField from "../models/information/informationField.model";
import { Kind } from "../types/information.type";
import { createInformationField } from "./resourceField.service";

// The definition of an object: everything it has been given anywhere, as fields and other objects (children). What is
// in it at one place is not here: those are the entries in its entry (resource.service)

type User = Pick<UserJwtPayload, 'environmentId'>;

export async function createInformationObject(user: User, objectName: string) {
    return new InformationObject({ environmentId: user.environmentId, objectName }).save();
}

// These objects with everything in them, also further down: the objects themselves are part of it
export async function getObjectContents(user: User, objectIds: string[]) {
    const objects = new Map<string, IInformationObject>();
    const fieldIds = new Set<string>();
    let next = objectIds;
    while(next.length) {
        const found = await InformationObject.find({ _id: { $in: next }, environmentId: user.environmentId });
        found.forEach((object) => objects.set(object._id.toString(), object));
        const children = found.flatMap((object) => object.children);
        children.filter((child) => child.kind === 'field').forEach((child) => fieldIds.add(child.id.toString()));
        next = [...new Set(children.filter((child) => child.kind === 'object').map((child) => child.id.toString()))]
            .filter((id) => !objects.has(id));
    }
    return { objects: [...objects.values()], objectIds: new Set(objects.keys()), fieldIds };
}

// The object itself, and the objects that have it in them, also further up
export async function getContainingObjectIds(user: User, objectId: string) {
    const ids = new Set([objectId]);
    let next = [objectId];
    while(next.length) {
        const containing = await InformationObject.find({ environmentId: user.environmentId, 'children.id': { $in: next } }, { _id: 1 });
        next = containing.map((object) => object._id.toString()).filter((id) => !ids.has(id));
        next.forEach((id) => ids.add(id));
    }
    return [...ids];
}

async function findName(user: User, kind: Kind, informationId: string) {
    const filter = { _id: informationId, environmentId: user.environmentId };
    return kind === 'field'
        ? (await InformationField.findOne(filter))?.fieldName
        : (await InformationObject.findOne(filter))?.objectName;
}

// Puts a field or object in the definition of the object, when it is not in there yet. An object never contains
// itself, also not further down
export async function addToObject(user: User, objectId: string, kind: Kind, informationId: string) {
    const object = await InformationObject.findOne({ _id: objectId, environmentId: user.environmentId });
    if(!object) throw new Error("Information object not found");
    const name = await findName(user, kind, informationId);
    if(name === undefined) throw new Error(`Information ${kind} not found`);
    if(object.children.some((child) => child.id.toString() === informationId)) return object;

    if(kind === 'object' && (await getObjectContents(user, [informationId])).objectIds.has(objectId)) {
        throw new Error(informationId === objectId
            ? `${name} cannot go in itself`
            : `${name} cannot go in ${object.objectName}: ${object.objectName} is already in ${name}`);
    }
    const updated = await InformationObject.findOneAndUpdate(
        { _id: objectId, environmentId: user.environmentId, 'children.id': { $ne: informationId } },
        { $push: { children: { kind, id: new Types.ObjectId(informationId) } } },
        { returnDocument: 'after' }
    );
    return updated ?? object;
}

// What goes in an object: an existing field or object, or a new one with this name
export type ObjectChildToAdd = { kind: Kind } & ({ name: string } | { id: string });

export async function addObjectChild(user: User, objectId: string, child: ObjectChildToAdd) {
    let id: string;
    if('name' in child) {
        const name = typeof child.name === 'string' ? child.name.trim() : '';
        if(!name) throw new Error(`Choose the ${child.kind}, or give a new one a name`);
        if(!(await InformationObject.exists({ _id: objectId, environmentId: user.environmentId }))) throw new Error("Information object not found");
        id = child.kind === 'field'
            ? (await createInformationField(user as UserJwtPayload, name))._id.toString()
            : (await createInformationObject(user, name))._id.toString();
    }
    else id = child.id;

    await addToObject(user, objectId, child.kind, id);
    const contents = await getObjectContents(user, [objectId]);
    return {
        informationObjects: contents.objects,
        informationFields: await InformationField.find({ _id: { $in: [...contents.fieldIds] }, environmentId: user.environmentId })
    };
}

// Takes it out of the definition. Use removeObjectChild (resource.service): it can only go when no place has it in the object
export async function pullFromObject(user: User, objectId: string, informationId: string) {
    const informationObject = await InformationObject.findOneAndUpdate(
        { _id: objectId, environmentId: user.environmentId },
        { $pull: { children: { id: new Types.ObjectId(informationId) } } },
        { returnDocument: 'after' }
    );
    if(!informationObject) throw new Error("Information object not found");
    return informationObject;
}
