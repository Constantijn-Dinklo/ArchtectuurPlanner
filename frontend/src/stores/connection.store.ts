import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useToast } from "primevue";
import api from "../helpers/axios";
import { mergeById, shareRequest } from "../helpers/mergeById";
import type { Connection, ConnectionInput, ConnectionPatch } from "../types/connection.types";
import { refreshAfterChange } from "../services/refresh";
import { useActionStore } from "./action.store";

export const useConnectionStore = defineStore('connection', () => {
    const connections = ref<Connection[]>([]);

    const toast = useToast();
    const actionStore = useActionStore();

    const fetchConnections = shareRequest(async () => {
        const res = await api.get<Connection[]>('/connections');
        connections.value = mergeById(connections.value, res.data);
    });

    const byId = computed(() => new Map(connections.value.map(connection => [connection.id, connection])));

    // The connections of each part, in either direction
    const byPart = computed(() => {
        const map = new Map<string, Connection[]>();
        const add = (partId: string, connection: Connection) => {
            const list = map.get(partId);
            if (list) list.push(connection);
            else map.set(partId, [connection]);
        };
        for (const connection of connections.value) {
            add(connection.source.id, connection);
            if (connection.target.id !== connection.source.id) add(connection.target.id, connection);
        }
        return map;
    });

    function getConnection(id: string | null | undefined) {
        return id ? byId.value.get(id) : undefined;
    }

    // The connections from the source to the target, or in both directions
    function getConnectionsBetween(sourceId: string, targetId: string, bothDirections = false) {
        return getPartConnections(sourceId).filter(connection =>
            (connection.source.id === sourceId && connection.target.id === targetId) ||
            (bothDirections && connection.source.id === targetId && connection.target.id === sourceId)
        );
    }

    // The connections of a part, in either direction
    function getPartConnections(partId: string) {
        return byPart.value.get(partId) ?? [];
    }

    // The connections into or out of a part
    function getConnectionsInto(partId: string) {
        return getPartConnections(partId).filter(connection => connection.target.id === partId);
    }

    function getConnectionsOutOf(partId: string) {
        return getPartConnections(partId).filter(connection => connection.source.id === partId);
    }

    // The flows through a connection change with it, and with them the inputs of applications and what external
    // elements receive: refreshAfterChange reloads those

    // The backend refuses a connection that does not fit (an api of another resource, ends that do not exist), so show why
    async function withErrorToast<T>(request: () => Promise<T>): Promise<T | undefined> {
        try {
            const result = await request();
            await refreshAfterChange();
            return result;
        }
        catch(error: any) {
            toast.add({
                severity: 'warn',
                summary: error.response?.data?.error ?? 'Could not change the connection',
                life: 3000
            });
            return undefined;
        }
    }

    function createConnection(input: ConnectionInput) {
        return withErrorToast(async () => {
            const res = await api.post<Connection>('/connections', input);
            if (!getConnection(res.data.id)) connections.value = [...connections.value, res.data];
            return res.data;
        });
    }

    // Connects the two when nothing connects them yet; the backend chooses the kind that fits them
    function connectParts(sourceId: string, targetId: string) {
        return withErrorToast(async () => {
            const res = await api.post<Connection>('/connections/connect', { sourceId, targetId });
            if (!getConnection(res.data.id)) connections.value = [...connections.value, res.data];
            return res.data;
        });
    }

    function updateConnection(id: string, patch: ConnectionPatch) {
        return withErrorToast(async () => {
            const res = await api.patch<Connection>(`/connections/${id}`, patch);
            connections.value = connections.value.map(connection => connection.id === id ? res.data : connection);
            return res.data;
        });
    }

    // The flows through the connection go with it
    function deleteConnection(id: string) {
        return withErrorToast(async () => {
            await api.delete(`/connections/${id}`);
            connections.value = connections.value.filter(connection => connection.id !== id);
            return true;
        });
    }

    // One way from one resource to another, with its flows. After the last one the two stay connected as undecided
    function removeWay(connectionId: string) {
        return actionStore.run(() => api.post('/connections/removeWay', { connectionId }));
    }

    // Every connection from one resource to another, in this direction, with their flows
    function disconnect(sourceId: string, targetId: string) {
        return actionStore.run(() => api.post('/connections/disconnect', { sourceId, targetId }));
    }

    return {
        connections,
        fetchConnections,
        getConnection,
        getConnectionsBetween,
        getPartConnections,
        getConnectionsInto,
        getConnectionsOutOf,
        createConnection,
        connectParts,
        updateConnection,
        deleteConnection,
        removeWay,
        disconnect
    };
});
