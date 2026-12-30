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
    sourceId: string;
    targetId: string;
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
        if (flow.target.resourceId !== connection.target.id) return flow.target.resourceId;
        if (flow.source.resourceId !== connection.source.id) return flow.source.resourceId;
        return null;
    }

    function getConnectionPieces(connection: Connection): ConnectionPiece[] {
        const flows = informationFlowStore.getConnectionFlows(connection.id);
        if (!flows.length) {
            return [{ connection, sourceId: getVisibleEndId(connection.source.id), targetId: getVisibleEndId(connection.target.id), partId: null, flows: [] }];
        }

        const pieces = new Map<string, ConnectionPiece>();
        for (const flow of flows) {
            const sourceId = getVisibleEndId(flow.source.resourceId);
            const targetId = getVisibleEndId(flow.target.resourceId);
            const partId = getInnerPartId(connection, flow);
            const key = `${sourceId}>${targetId}>${partId ?? ''}`;
            const piece = pieces.get(key) ?? { connection, sourceId, targetId, partId, flows: [] };
            piece.flows.push(flow);
            pieces.set(key, piece);
        }
        return [...pieces.values()];
    }

    return { getVisibleEndId, getConnectionPieces };
}
