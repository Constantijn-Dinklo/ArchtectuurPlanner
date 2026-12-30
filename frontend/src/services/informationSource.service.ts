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

    function getCarryingConnections(sourceId: string, targetId: string): Connection[] {
        const sourceIds = getHolderIds(sourceId);
        const targetIds = getHolderIds(targetId);
        return sourceIds.flatMap(sourceId => connectionStore.getConnectionsOutOf(sourceId))
            .filter(connection => targetIds.includes(connection.target.id));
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

    function fits(kind: ConnectionKind, sourceId: string, targetId: string) {
        return allowsEnds(kind, getPart(sourceId)?.type, getPart(targetId)?.type);
    }

    function canGoThroughApi(sourceId: string, targetId: string) {
        return CONNECTION_KIND_NAMES.some(kind => getConnectionKindRule(kind).throughApiOfSource && fits(kind, sourceId, targetId));
    }

    function getApiMethodOptions(sourceId: string, targetId: string): MethodOption[] {
        if (!canGoThroughApi(sourceId, targetId)) return [];
        return apiStore.getOwnerApis(sourceId).map(api => ({
            key: `api:${api.id}`, kind: 'api' as const, apiId: api.id, label: api.url, icon: getConnectionKindInfo('api').icon
        }));
    }

    function getOtherMethodOptions(sourceId: string, targetId: string): MethodOption[] {
        return CONNECTION_KIND_NAMES
            .filter(kind => {
                const rule = getConnectionKindRule(kind);
                return rule.carriesInformation && !rule.throughApiOfSource && fits(kind, sourceId, targetId);
            })
            .map(getConnectionKindInfo)
            .map(option => ({ key: option.kind, kind: option.kind, apiId: null, label: option.label, icon: option.icon }));
    }

    return { getHolderIds, getCarryingConnections, describeConnection, describeFlowRoute, canGoThroughApi, getApiMethodOptions, getOtherMethodOptions };
}
