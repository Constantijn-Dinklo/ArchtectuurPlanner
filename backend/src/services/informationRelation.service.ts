import { UserJwtPayload } from "../middelware";
import ResourceFieldRelation from "../models/information/resourceFieldRelation.model";
import ResourceObjectRelation from "../models/information/resourceObjectRelation.model";
import { describeType, getReceivingSlot, getRelationRoutes, getSlotRule, isHolder, Slot } from "../types/resource.type";
import { addToSlot, findResource, getResourceType, holdsInformation, removeFromSlot, syncSlotsWithRelations } from "./resource.service";
import { getConnectionKindRule } from "../types/connection.type";
import { connectParts, deleteConnection, getCarryingConnections, getConnection, getHolderIds } from "./connection.service";

// Every relation is one piece of information moving from a source to a target, through a connection whose ends hold
// the ends of the relation: the same resource, or the database of a table or file location of a file. The one
// exception: inside one resource whose type has internal flows (from its input to its output) there is no connection.
//
// A relation follows the slots (SLOTS in types/resource.type.ts): it goes out of a slot of the source that sends and
// that holds the information, into a slot of the target that receives. Inside one resource it goes along one of the
// internal flows of its type instead.
//
// Only resources that hold information (holders) are the ends of relations. Relations added by hand, from what a
// resource receives from or sends to another resource, also give the receiver what it receives, in the slot of its
// type that receives (types/resource.type.ts). When the last relation that brings it is removed, an input goes as
// well; what a table or file contains stays.

type Kind = 'field' | 'object';
type User = Pick<UserJwtPayload, 'environmentId'>;

export interface RelationToCreate {
    kind: Kind;
    informationId: string;
    sourceResourceId: string;
    targetResourceId: string;
    // The slot of the target it goes into, when the caller chose one; otherwise any slot of the target that fits
    targetSlot?: Slot;
    connectionId?: string | null;
}

function getModel(kind: Kind) {
    return (kind === 'field' ? ResourceFieldRelation : ResourceObjectRelation) as typeof ResourceFieldRelation;
}

function getIdKey(kind: Kind) {
    return kind === 'field' ? 'informationFieldId' : 'informationObjectId';
}

// The connection has to exist and its ends have to hold the ends of the relation
export async function checkRelationConnection(user: User, sourceId: string, targetId: string, connectionId: string) {
    const connection = await getConnection(user, connectionId);
    if(!connection) throw new Error("The connection of the relation does not exist");
    if(!getConnectionKindRule(connection.kind).carriesInformation) throw new Error("Choose how the information goes first");
    if(!(await getHolderIds(user, sourceId)).includes(connection.source.id) || !(await getHolderIds(user, targetId)).includes(connection.target.id)) {
        throw new Error("The connection does not go from the source to the target of the relation");
    }
}

// The relation has to follow one of the routes the slots allow, and the source has to have the information where the
// route starts
async function checkRelationSlots(user: User, relation: RelationToCreate, isInside: boolean) {
    const source = await findResource(user, relation.sourceResourceId);
    const target = isInside ? source : await findResource(user, relation.targetResourceId);
    if(!source || !isHolder(source.type)) throw new Error("Unknown source");
    if(!target || !isHolder(target.type)) throw new Error("Unknown target");

    const routes = getRelationRoutes(source.type, target.type, isInside)
        .filter((route) => !relation.targetSlot || route.to === relation.targetSlot);
    if(!routes.length) {
        if(isInside) throw new Error("Information cannot go from this resource to itself");
        throw new Error(relation.targetSlot
            ? `The ${relation.targetSlot} of ${describeType(target.type)} cannot receive information from another resource`
            : `${describeType(source.type, true)} cannot send information to ${describeType(target.type)}`);
    }

    const fromSlots = [...new Set(routes.map((route) => route.from))];
    if(!(await holdsInformation(user, source, fromSlots, relation.kind, relation.informationId))) {
        throw new Error(`${source.name} does not have this ${relation.kind} in its ${fromSlots.join(' or ')}, so it cannot send it`);
    }
    return { sourceType: source.type, targetType: target.type };
}

// Creates the relation, unless the same one already exists. Every relation is made here
export async function createRelation(user: User, relation: RelationToCreate) {
    const isInside = relation.sourceResourceId === relation.targetResourceId;
    const { sourceType, targetType } = await checkRelationSlots(user, relation, isInside);
    const connectionId = isInside ? null : relation.connectionId ?? null;
    if(!isInside && !connectionId) throw new Error("A relation goes through one connection");
    if(connectionId) await checkRelationConnection(user, relation.sourceResourceId, relation.targetResourceId, connectionId);

    const fields = {
        environmentId: user.environmentId,
        [getIdKey(relation.kind)]: relation.informationId,
        sourceResourceId: relation.sourceResourceId,
        sourceResourceType: sourceType,
        targetResourceId: relation.targetResourceId,
        targetResourceType: targetType,
        connectionId
    };
    const Model = getModel(relation.kind);
    return { relation: await Model.findOne(fields) ?? await Model.create(fields), targetType };
}

// Information one resource receives from another, added by hand. Without a chosen connection it goes through a
// connection between the two, made when there is none. With several, it can be moved to another one afterwards
export async function addInformationRelation(user: UserJwtPayload, relation: RelationToCreate) {
    if(relation.sourceResourceId === relation.targetResourceId) throw new Error("A resource cannot receive from itself");

    let connectionId = relation.connectionId ?? null;
    if(!connectionId) {
        const connection = (await getCarryingConnections(user, relation.sourceResourceId, relation.targetResourceId))
            .find((candidate) => getConnectionKindRule(candidate.kind).carriesInformation);
        connectionId = connection?.id ?? (await connectParts(user, relation.sourceResourceId, relation.targetResourceId)).id;
    }

    const created = await createRelation(user, { ...relation, connectionId });
    await addToReceiver(user, relation.targetResourceId, relation.kind, relation.informationId);
    return created.relation;
}

// Moves the relation to another connection between the same two
export async function setRelationConnection(user: User, kind: Kind, relationId: string, connectionId: string) {
    const Model = getModel(kind);
    const relation = await Model.findOne({ _id: relationId, environmentId: user.environmentId });
    if(!relation) return undefined;

    await checkRelationConnection(user, relation.sourceResourceId.toString(), relation.targetResourceId.toString(), connectionId);
    relation.connectionId = connectionId as any;
    await relation.save();
    return relation;
}

// The receiver holds what it receives, in the slot of its type that receives
export async function addToReceiver(user: User, resourceId: string, kind: Kind, informationId: string) {
    const type = await getResourceType(user, resourceId);
    const slot = type && getReceivingSlot(type);
    if(!slot) return;
    if(getSlotRule(slot).followsRelations) await syncSlotsWithRelations(user, resourceId);
    else await addToSlot(user, resourceId, slot, kind, informationId);
}

export async function removeInformationRelation(user: UserJwtPayload, kind: Kind, relationId: string) {
    const Model = getModel(kind);
    const relation = await Model.findOne({ _id: relationId, environmentId: user.environmentId });
    if(!relation) return { status: 404, message: "Relation not found" };
    await relation.deleteOne();

    const targetId = relation.targetResourceId.toString();
    const informationId = (kind === 'field'
        ? (relation as any).informationFieldId
        : (relation as any).informationObjectId).toString();

    const type = await getResourceType(user, targetId);
    const slot = type && getReceivingSlot(type);
    if(slot && getSlotRule(slot).followsRelations) await syncSlotsWithRelations(user, targetId);
    if(slot && getSlotRule(slot).removedWithLastRelation) {
        // Still received from another resource: the input stays
        const stillReceived = await Model.exists({
            environmentId: user.environmentId,
            [getIdKey(kind)]: informationId,
            targetResourceId: targetId,
            sourceResourceId: { $ne: targetId }
        });
        if(!stillReceived) await removeFromSlot(user, targetId, slot, kind, informationId);
    }

    return { status: 200, message: "Relation removed" };
}

// A connection goes with everything that goes through it
export async function deleteConnectionWithRelations(user: UserJwtPayload, connectionId: string) {
    for(const kind of ['field', 'object'] as const) {
        const relations = await getModel(kind).find({ environmentId: user.environmentId, connectionId });
        for(const relation of relations) await removeInformationRelation(user, kind, relation._id.toString());
    }
    return deleteConnection(user, connectionId);
}
