import { computed } from "vue";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import { usePartService } from "./part.service";
import { useCanvasEndService } from "./canvasEnd.service";
import type { Kind } from "../types/resource.type";

// A problem with the information transfer between two resources, with what to do about it
export interface ConnectionWarning {
    severity: 'error' | 'warning';
    title: string;
    // The information or connections the warning is about
    items: string[];
    hint: string;
}

// Every flow goes through a connection. What can still be wrong or unclear about it:
// - it goes through an api that does not send it (a field also counts as sent when an object it is part of is sent)
// - it goes through a connection of which nobody knows yet how it works
export function useInformationTransferService() {
    const informationFlowStore = useInformationFlowStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFieldStore = useInformationFieldStore();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const partService = usePartService();
    const { getVisibleEndId } = useCanvasEndService();

    // Whether the api of the flow's connection sends the information; true when it does not go through an api
    function isSentByApi(flow: InformationFlow) {
        const connection = connectionStore.getConnection(flow.connectionId);
        if (connection?.kind !== 'api') return true;
        const api = apiStore.getApi(connection.apiId);
        if (!api) return false;
        if (flow.kind === 'object') return api.informationObjectIds.includes(flow.informationId);
        if (api.informationFieldIds.includes(flow.informationId)) return true;
        return api.informationObjectIds.some(objectId =>
            informationObjectStore.getInformationObject(objectId)?.informationFieldIds.includes(flow.informationId)
        );
    }

    const unsentFlows = computed(() => informationFlowStore.flows.filter(flow => !isSentByApi(flow)));

    // Keyed by `${targetResourceId}:${informationId}`, the value is the id of the resource it comes from
    const unsentInputs = computed(() => new Map(
        unsentFlows.value.map(flow => [`${flow.target.resourceId}:${flow.informationId}`, flow.source.resourceId])
    ));

    // Returns the id of the resource the input comes from through an api that does not send it
    function getUnsentInputSource(applicationId: string, informationId: string) {
        return unsentInputs.value.get(`${applicationId}:${informationId}`);
    }

    // The names of the information of these flows, objects first
    function getNames(flows: InformationFlow[]) {
        const names = (kind: Kind, getName: (id: string) => string) =>
            flows.filter(flow => flow.kind === kind).map(flow => getName(flow.informationId));
        return [...new Set([
            ...names('object', id => `▱ ${informationObjectStore.getInformationObject(id)?.objectName ?? 'Unknown object'}`),
            ...names('field', id => informationFieldStore.getInformationField(id)?.fieldName ?? 'Unknown field')
        ])];
    }

    // What goes along each arrow that needs a warning, worked out once per change instead of once per arrow. The
    // flows drawn on an arrow have their ends drawn at its ends, by the same rule as the arrow itself (a script at
    // its application while scripts are hidden, a file at its file location while files are hidden)
    interface ArrowFlows {
        unsent: InformationFlow[];
        unknown: InformationFlow[];
    }

    const arrowKey = (sourceId: string, targetId: string) => `${sourceId}>${targetId}`;

    const flowsPerArrow = computed(() => {
        const arrows = new Map<string, ArrowFlows>();
        const getArrow = (flow: InformationFlow) => {
            const key = arrowKey(getVisibleEndId(flow.source.resourceId), getVisibleEndId(flow.target.resourceId));
            let arrow = arrows.get(key);
            if (!arrow) {
                arrow = { unsent: [], unknown: [] };
                arrows.set(key, arrow);
            }
            return arrow;
        };
        const isThroughUnknown = (flow: InformationFlow) => connectionStore.getConnection(flow.connectionId)?.kind === 'unknown';

        unsentFlows.value.forEach(flow => getArrow(flow).unsent.push(flow));
        informationFlowStore.flows.filter(isThroughUnknown).forEach(flow => getArrow(flow).unknown.push(flow));
        return arrows;
    });

    // All warnings for what goes along one arrow, from the source to the target, used by the canvas edge and the
    // connection details
    function getConnectionWarnings(sourceId: string, targetId: string): ConnectionWarning[] {
        const warnings: ConnectionWarning[] = [];
        const arrow = flowsPerArrow.value.get(arrowKey(sourceId, targetId));
        if (!arrow) return warnings;
        const sourceName = partService.getPart(sourceId)?.name ?? 'the source';

        const unsentNames = getNames(arrow.unsent);
        if (unsentNames.length) {
            warnings.push({
                severity: 'warning',
                title: 'Sent through an API that does not send it',
                items: unsentNames,
                hint: `Add them to the API of ${sourceName}, or move them to another connection.`
            });
        }

        const unknownNames = getNames(arrow.unknown);
        if (unknownNames.length) {
            warnings.push({
                severity: 'warning',
                title: 'Not known yet how this gets there',
                items: unknownNames,
                hint: 'Find out how the information is transferred, and set the kind of the connection.'
            });
        }

        return warnings;
    }

    return { isSentByApi, getUnsentInputSource, getConnectionWarnings };
}
