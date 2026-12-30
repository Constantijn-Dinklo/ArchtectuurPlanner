import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import type { InformationFlow } from "../stores/information/informationFlow.store";
import { usePartService } from "./part.service";
import { allowsEnds, CONNECTION_KIND_NAMES, getConnectionKindInfo, getConnectionKindRule, type Connection, type ConnectionKind } from "../types/connection.types";

export interface MethodOption {
    key: string;
    kind: ConnectionKind;
    apiId: string | null;
    label: string;
    icon: string;
}

export function useInformationSourceService() {
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const { getHolderIds, getPart } = usePartService();

    function getCarryingConnections(sourceResourceId: string, targetResourceId: string): Connection[] {
        const sourceResourceIds = getHolderIds(sourceResourceId);
        const targetResourceIds = getHolderIds(targetResourceId);
        return sourceResourceIds.flatMap(sourceResourceId => connectionStore.getConnectionsOutOf(sourceResourceId))
            .filter(connection => targetResourceIds.includes(connection.targetResource.id));
    }

    function describeConnection(connection: Connection) {
        const kind = connection.kind === 'api'
            ? `API ${apiStore.getApi(connection.apiId)?.url ?? ''}`.trim()
            : getConnectionKindInfo(connection.kind).label;
        return connection.description ? `${kind}: ${connection.description}` : kind;
    }

    function describeFlowRoute(flow: InformationFlow) {
        const connection = connectionStore.getConnection(flow.connectionId);
        return connection ? describeConnection(connection) : undefined;
    }

    function fits(kind: ConnectionKind, sourceResourceId: string, targetResourceId: string) {
        return allowsEnds(kind, getPart(sourceResourceId)?.type, getPart(targetResourceId)?.type);
    }

    function canGoThroughApi(sourceResourceId: string, targetResourceId: string) {
        return CONNECTION_KIND_NAMES.some(kind => getConnectionKindRule(kind).throughApiOfSource && fits(kind, sourceResourceId, targetResourceId));
    }

    function getApiMethodOptions(sourceResourceId: string, targetResourceId: string): MethodOption[] {
        if (!canGoThroughApi(sourceResourceId, targetResourceId)) return [];
        return apiStore.getOwnerApis(sourceResourceId).map(api => ({
            key: `api:${api.id}`, kind: 'api' as const, apiId: api.id, label: api.url, icon: getConnectionKindInfo('api').icon
        }));
    }

    function getOtherMethodOptions(sourceResourceId: string, targetResourceId: string): MethodOption[] {
        return CONNECTION_KIND_NAMES
            .filter(kind => {
                const rule = getConnectionKindRule(kind);
                return rule.carriesInformation && !rule.throughApiOfSource && fits(kind, sourceResourceId, targetResourceId);
            })
            .map(getConnectionKindInfo)
            .map(option => ({ key: option.kind, kind: option.kind, apiId: null, label: option.label, icon: option.icon }));
    }

    return { getHolderIds, getCarryingConnections, describeConnection, describeFlowRoute, canGoThroughApi, getApiMethodOptions, getOtherMethodOptions };
}
