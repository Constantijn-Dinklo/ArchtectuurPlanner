import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import {
    useInformationFlowStore,
    type FieldFlow,
    type ObjectFlow
} from "../stores/information/informationFlow.store";
import { getInternalFlows, type DataSection } from "../types/resource.type";
import { useInformationFieldStore } from "../stores/information/informationField.store";

export type InformationKind = 'field' | 'object';
export type DataSectionFlow = FieldFlow | ObjectFlow;

// A note on a row of information: a warning that it does not get where it should, or that nothing uses it
export interface RowNote {
    text: string;
    tone: 'warning' | 'unused';
}

// What is in a data section of a resource and how it got there. Information arrives in a data section through a flow
// that ends there: from another resource, or from another data section of the resource itself (an application or
// script forwards from its input to its output). Everything else in the data section is there without a flow: made
// there, or no longer brought there.
// A flow knows the data section it goes into, so this works the same for every type
export function useDataSectionInformationService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();

    function getInternalFlowsInto(resourceId: string, dataSection: DataSection) {
        const resource = resourceStore.getResource(resourceId);
        return resource ? getInternalFlows(resource.type).filter((internalFlow) => internalFlow.to === dataSection) : [];
    }

    // The flow that brings this information into the data section, if there is one
    function getArrivingFlow(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string): DataSectionFlow | undefined {
        return informationFlowStore.getFlowsInto(resourceId).find(flow => {
            if (flow.target.dataSection !== dataSection) return false;
            return kind === 'field'
                ? 'informationFieldId' in flow && flow.informationFieldId === informationId
                : 'informationObjectId' in flow && flow.informationObjectId === informationId;
        });
    }

    // The fields and objects in the data section, split in what arrived through a flow and what is there without one
    function getSplit(resourceId: string, dataSection: DataSection) {
        const information = resourceStore.getDataSection(resourceId, dataSection);
        const split = (kind: InformationKind, ids: string[]) => {
            const arrived = ids.filter(id => getArrivingFlow(resourceId, dataSection, kind, id));
            return { arrived, withoutFlow: ids.filter(id => !arrived.includes(id)) };
        };
        const fields = split('field', information.fieldIds);
        const objects = split('object', information.objectIds);
        return {
            arrived: { fieldIds: fields.arrived, objectIds: objects.arrived },
            withoutFlow: { fieldIds: fields.withoutFlow, objectIds: objects.withoutFlow }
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

    // A warning for information that nothing brings into the data section. Information that a flow brings is fine, wherever
    // it comes from, so only the first place in a chain can warn. There it is fine when the resource is the source of
    // the information; without a source it warns that it has none, otherwise that nothing brings it here
    function getMissingFlowNote(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string): RowNote | undefined {
        if (getArrivingFlow(resourceId, dataSection, kind, informationId)) return undefined;
        const source = kind === 'field'
            ? informationFieldStore.getInformationField(informationId)?.source
            : informationObjectStore.getInformationObject(informationId)?.source;
        if (!source) return { text: 'No source: choose where it comes from in the data catalogue', tone: 'warning' };
        if ((source.componentId ?? source.resourceId) === resourceId) return undefined;
        const sourceName = resourceStore.getResource(source.componentId ?? source.resourceId)?.name ?? 'its source';
        return { text: `Nothing brings it here from ${sourceName}`, tone: 'warning' };
    }

    return { getArrivingFlow, getSplit, getFlowingIn, getMissingFlowNote };
}
