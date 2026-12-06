import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import {
    useInformationRelationStore,
    type ResourceFieldRelation,
    type ResourceObjectRelation
} from "../stores/information/informationRelation.store";
import { RESOURCE_TYPES, SLOTS, type Slot } from "../types/resource.type";

export type InformationKind = 'field' | 'object';
export type SlotRelation = ResourceFieldRelation | ResourceObjectRelation;

// A note on a row of information: a warning that it does not get where it should, or that nothing uses it
export interface RowNote {
    text: string;
    tone: 'warning' | 'unused';
}

// What is in a slot of a resource and how it got there. Information arrives in a slot through a relation: from another
// resource into a slot that receives, or from another slot of the resource itself along one of its internal flows (an
// application or script forwards from its input to its output). Everything else in the slot was made there.
// Which slots receive and which flows a type has come from the type tables, so this works the same for every type
export function useSlotInformationService() {
    const resourceStore = useResourceStore();
    const informationObjectStore = useInformationObjectStore();
    const informationRelationStore = useInformationRelationStore();

    function getInternalFlowsInto(resourceId: string, slot: Slot) {
        const resource = resourceStore.getResource(resourceId);
        return resource ? RESOURCE_TYPES[resource.type].internalFlows.filter(flow => flow.to === slot) : [];
    }

    // The relation that brings this information into the slot, if there is one
    function getArrivingRelation(resourceId: string, slot: Slot, kind: InformationKind, informationId: string): SlotRelation | undefined {
        const fromOutside = SLOTS[slot].receives;
        const fromInside = getInternalFlowsInto(resourceId, slot).length > 0;
        return informationRelationStore.getRelationsInto(resourceId).find(relation => {
            const isInside = relation.sourceResourceId === resourceId;
            if (isInside ? !fromInside : !fromOutside) return false;
            return kind === 'field'
                ? 'informationFieldId' in relation && relation.informationFieldId === informationId
                : 'informationObjectId' in relation && relation.informationObjectId === informationId;
        });
    }

    // The fields and objects in the slot, split in what arrived through a relation and what was made here
    function getSplit(resourceId: string, slot: Slot) {
        const information = resourceStore.getSlot(resourceId, slot);
        const split = (kind: InformationKind, ids: string[]) => {
            const arrived = ids.filter(id => getArrivingRelation(resourceId, slot, kind, id));
            return { arrived, made: ids.filter(id => !arrived.includes(id)) };
        };
        const fields = split('field', information.fieldIds);
        const objects = split('object', information.objectIds);
        return {
            arrived: { fieldIds: fields.arrived, objectIds: objects.arrived },
            made: { fieldIds: fields.made, objectIds: objects.made }
        };
    }

    // What the slots that flow into this slot hold: their fields and objects, and the fields inside those objects, so
    // a single field can be forwarded out of an object
    function getFlowingIn(resourceId: string, slot: Slot) {
        const fieldIds = new Set<string>();
        const objectIds = new Set<string>();
        for (const flow of getInternalFlowsInto(resourceId, slot)) {
            const from = resourceStore.getSlot(resourceId, flow.from);
            from.fieldIds.forEach(id => fieldIds.add(id));
            for (const objectId of from.objectIds) {
                objectIds.add(objectId);
                informationObjectStore.getInformationObject(objectId)?.informationFieldIds.forEach(id => fieldIds.add(id));
            }
        }
        return { fieldIds: [...fieldIds], objectIds: [...objectIds] };
    }

    // Information forwarded from inside the resource that the slot it comes from no longer holds: it cannot get here
    function isCutOff(resourceId: string, slot: Slot, kind: InformationKind, informationId: string) {
        const relation = getArrivingRelation(resourceId, slot, kind, informationId);
        if (!relation || relation.sourceResourceId !== resourceId) return false;
        const flowingIn = getFlowingIn(resourceId, slot);
        return !(kind === 'field' ? flowingIn.fieldIds : flowingIn.objectIds).includes(informationId);
    }

    return { getArrivingRelation, getSplit, getFlowingIn, isCutOff };
}
