import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import {
    useInformationFlowStore,
    type FieldFlow,
    type ObjectFlow
} from "../stores/information/informationFlow.store";
import { RESOURCE_TYPES, SLOTS, type Slot } from "../types/resource.type";

export type InformationKind = 'field' | 'object';
export type SlotFlow = FieldFlow | ObjectFlow;

// A note on a row of information: a warning that it does not get where it should, or that nothing uses it
export interface RowNote {
    text: string;
    tone: 'warning' | 'unused';
}

// What is in a slot of a resource and how it got there. Information arrives in a slot through a flow: from another
// resource into a slot that receives, or from another slot of the resource itself along one of its internal flows (an
// application or script forwards from its input to its output). Everything else in the slot was made there.
// Which slots receive and which flows a type has come from the type tables, so this works the same for every type
export function useSlotInformationService() {
    const resourceStore = useResourceStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();

    function getInternalFlowsInto(resourceId: string, slot: Slot) {
        const resource = resourceStore.getResource(resourceId);
        return resource ? RESOURCE_TYPES[resource.type].internalFlows.filter((internalFlow) => internalFlow.to === slot) : [];
    }

    // The flow that brings this information into the slot, if there is one
    function getArrivingFlow(resourceId: string, slot: Slot, kind: InformationKind, informationId: string): SlotFlow | undefined {
        const fromOutside = SLOTS[slot].receives;
        const fromInside = getInternalFlowsInto(resourceId, slot).length > 0;
        return informationFlowStore.getFlowsInto(resourceId).find(flow => {
            const isInside = flow.sourceResourceId === resourceId;
            if (isInside ? !fromInside : !fromOutside) return false;
            return kind === 'field'
                ? 'informationFieldId' in flow && flow.informationFieldId === informationId
                : 'informationObjectId' in flow && flow.informationObjectId === informationId;
        });
    }

    // The fields and objects in the slot, split in what arrived through a flow and what was made here
    function getSplit(resourceId: string, slot: Slot) {
        const information = resourceStore.getSlot(resourceId, slot);
        const split = (kind: InformationKind, ids: string[]) => {
            const arrived = ids.filter(id => getArrivingFlow(resourceId, slot, kind, id));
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
        for (const internalFlow of getInternalFlowsInto(resourceId, slot)) {
            const from = resourceStore.getSlot(resourceId, internalFlow.from);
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
        const flow = getArrivingFlow(resourceId, slot, kind, informationId);
        if (!flow || flow.sourceResourceId !== resourceId) return false;
        const flowingIn = getFlowingIn(resourceId, slot);
        return !(kind === 'field' ? flowingIn.fieldIds : flowingIn.objectIds).includes(informationId);
    }

    return { getArrivingFlow, getSplit, getFlowingIn, isCutOff };
}
