import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import {
    useInformationFlowStore,
    type FieldFlow,
    type ObjectFlow
} from "../stores/information/informationFlow.store";
import { getDataSectionRule, getInternalFlows, type DataSection } from "../types/resource.type";

export type InformationKind = 'field' | 'object';
export type DataSectionFlow = FieldFlow | ObjectFlow;

// A note on a row of information: a warning that it does not get where it should, or that nothing uses it
export interface RowNote {
    text: string;
    tone: 'warning' | 'unused';
}

// What is in a data section of a resource and how it got there. Information arrives in a data section through a flow: from another
// resource into a data section that receives, or from another data section of the resource itself along one of its internal flows (an
// application or script forwards from its input to its output). Everything else in the data section was made there.
// Which data sections receive and which flows a type has come from the type tables, so this works the same for every type
export function useDataSectionInformationService() {
    const resourceStore = useResourceStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();

    function getInternalFlowsInto(resourceId: string, dataSection: DataSection) {
        const resource = resourceStore.getResource(resourceId);
        return resource ? getInternalFlows(resource.type).filter((internalFlow) => internalFlow.to === dataSection) : [];
    }

    // The flow that brings this information into the data section, if there is one
    function getArrivingFlow(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string): DataSectionFlow | undefined {
        const resource = resourceStore.getResource(resourceId);
        const fromOutside = !!resource && getDataSectionRule(resource.type, dataSection).receives;
        const fromInside = getInternalFlowsInto(resourceId, dataSection).length > 0;
        return informationFlowStore.getFlowsInto(resourceId).find(flow => {
            const isInside = flow.sourceResourceId === resourceId;
            if (isInside ? !fromInside : !fromOutside) return false;
            return kind === 'field'
                ? 'informationFieldId' in flow && flow.informationFieldId === informationId
                : 'informationObjectId' in flow && flow.informationObjectId === informationId;
        });
    }

    // The fields and objects in the data section, split in what arrived through a flow and what was made here
    function getSplit(resourceId: string, dataSection: DataSection) {
        const information = resourceStore.getDataSection(resourceId, dataSection);
        const split = (kind: InformationKind, ids: string[]) => {
            const arrived = ids.filter(id => getArrivingFlow(resourceId, dataSection, kind, id));
            return { arrived, made: ids.filter(id => !arrived.includes(id)) };
        };
        const fields = split('field', information.fieldIds);
        const objects = split('object', information.objectIds);
        return {
            arrived: { fieldIds: fields.arrived, objectIds: objects.arrived },
            made: { fieldIds: fields.made, objectIds: objects.made }
        };
    }

    // What the data sections that flow into this data section hold: their fields and objects, and the fields inside those objects, so
    // a single field can be forwarded out of an object
    function getFlowingIn(resourceId: string, dataSection: DataSection) {
        const fieldIds = new Set<string>();
        const objectIds = new Set<string>();
        for (const internalFlow of getInternalFlowsInto(resourceId, dataSection)) {
            const from = resourceStore.getDataSection(resourceId, internalFlow.from);
            from.fieldIds.forEach(id => fieldIds.add(id));
            for (const objectId of from.objectIds) {
                objectIds.add(objectId);
                informationObjectStore.getInformationObject(objectId)?.informationFieldIds.forEach(id => fieldIds.add(id));
            }
        }
        return { fieldIds: [...fieldIds], objectIds: [...objectIds] };
    }

    // Information forwarded from inside the resource that the data section it comes from no longer holds: it cannot get here
    function isCutOff(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string) {
        const flow = getArrivingFlow(resourceId, dataSection, kind, informationId);
        if (!flow || flow.sourceResourceId !== resourceId) return false;
        const flowingIn = getFlowingIn(resourceId, dataSection);
        return !(kind === 'field' ? flowingIn.fieldIds : flowingIn.objectIds).includes(informationId);
    }

    return { getArrivingFlow, getSplit, getFlowingIn, isCutOff };
}
