import { useUIStore } from "../stores/canvas/ui.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { getDisplay } from "../types/resource.type";
import type { Connection } from "../types/connection.types";
import { getCanvasEntityType, isResourceTypeVisible } from "../types/levelOfDetail";

// A connection as it is drawn: writing to two files of a file location is one connection, but two pieces
export interface ConnectionPiece {
    connection: Connection;
    // What it is drawn between, which can be the parent of what it connects
    sourceResourceId: string;
    targetResourceId: string;
    // The table or file inside an end; null when it goes between the ends themselves
    partId: string | null;
    flows: InformationFlow[];
}

export function useCanvasEndService() {
    const UIStore = useUIStore();
    const resourceStore = useResourceStore();
    const informationFlowStore = useInformationFlowStore();

    function hasOwnEdges(partId: string) {
        const resource = resourceStore.getResource(partId);
        if (!resource || !resource.parentId) return true;
        const display = getDisplay(resource);
        if (display === 'node') return true;
        return display === 'row' && isResourceTypeVisible(UIStore.levelOfDetail, getCanvasEntityType(resource.type));
    }

    function getVisibleEndId(partId: string): string {
        return hasOwnEdges(partId) ? partId : resourceStore.getResource(partId)?.parentId ?? partId;
    }

    function getInnerPartId(connection: Connection, flow: InformationFlow) {
        if (flow.targetInformationSection.resourceId !== connection.targetResource.id) return flow.targetInformationSection.resourceId;
        if (flow.sourceInformationSection.resourceId !== connection.sourceResource.id) return flow.sourceInformationSection.resourceId;
        return null;
    }

    function getConnectionPieces(connection: Connection): ConnectionPiece[] {
        const flows = informationFlowStore.getConnectionFlows(connection.id);
        if (!flows.length) {
            return [{ connection, sourceResourceId: getVisibleEndId(connection.sourceResource.id), targetResourceId: getVisibleEndId(connection.targetResource.id), partId: null, flows: [] }];
        }

        const pieces = new Map<string, ConnectionPiece>();
        for (const flow of flows) {
            const sourceResourceId = getVisibleEndId(flow.sourceInformationSection.resourceId);
            const targetResourceId = getVisibleEndId(flow.targetInformationSection.resourceId);
            const partId = getInnerPartId(connection, flow);
            const key = `${sourceResourceId}>${targetResourceId}>${partId ?? ''}`;
            const piece = pieces.get(key) ?? { connection, sourceResourceId, targetResourceId, partId, flows: [] };
            piece.flows.push(flow);
            pieces.set(key, piece);
        }
        return [...pieces.values()];
    }

    return { getVisibleEndId, getConnectionPieces };
}
