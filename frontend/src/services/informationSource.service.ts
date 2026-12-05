import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import type { ResourceRelation } from "../stores/information/informationRelation.store";
import { usePartService } from "./part.service";
import { allowsEnds, CONNECTION_KIND_NAMES, getConnectionKindInfo, getConnectionKindRule, type Connection, type ConnectionKind } from "../types/connection.types";

// One way information can go: an api of the sender, or another kind
export interface MethodOption {
    key: string;
    kind: ConnectionKind;
    apiId: string | null;
    label: string;
    icon: string;
}

// Which connection information comes through. A relation names its connection; this works out the connections it
// could go through instead, and how to show them
export function useInformationSourceService() {
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const { getHolderIds, getPart } = usePartService();

    // The connections information can go through from the source to the target: their ends are those parts, or hold them
    function getCarryingConnections(sourceId: string, targetId: string): Connection[] {
        const sourceIds = getHolderIds(sourceId);
        const targetIds = getHolderIds(targetId);
        return sourceIds.flatMap(sourceId => connectionStore.getConnectionsOutOf(sourceId))
            .filter(connection => targetIds.includes(connection.target.id));
    }

    // E.g. "API https://…/orders", "By hand: weekly export", "Unknown"
    function describeConnection(connection: Connection) {
        const kind = connection.kind === 'api'
            ? `API ${apiStore.getApi(connection.apiId)?.url ?? ''}`.trim()
            : getConnectionKindInfo(connection.kind).label;
        return connection.description ? `${kind}: ${connection.description}` : kind;
    }

    // What a relation goes through, as text: its connection
    function describeRelationRoute(relation: ResourceRelation) {
        const connection = connectionStore.getConnection(relation.connectionId);
        return connection ? describeConnection(connection) : undefined;
    }

    // Whether a connection of this kind can go from the source to the target (CONNECTION_KINDS)
    function fits(kind: ConnectionKind, sourceId: string, targetId: string) {
        return allowsEnds(kind, getPart(sourceId)?.type, getPart(targetId)?.type);
    }

    // Whether information can go from the source to the target through an api of the source
    function canGoThroughApi(sourceId: string, targetId: string) {
        return CONNECTION_KIND_NAMES.some(kind => getConnectionKindRule(kind).throughApiOfSource && fits(kind, sourceId, targetId));
    }

    // How information can go from the source to the target: through one of the apis of the source, or one of the
    // other ways. Only the kinds that fit the two ends and carry information ('not chosen yet' is no way)
    function getApiMethodOptions(sourceId: string, targetId: string): MethodOption[] {
        if (!canGoThroughApi(sourceId, targetId)) return [];
        return apiStore.getApplicationApis(sourceId).map(api => ({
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

    return { getHolderIds, getCarryingConnections, describeConnection, describeRelationRoute, canGoThroughApi, getApiMethodOptions, getOtherMethodOptions };
}
