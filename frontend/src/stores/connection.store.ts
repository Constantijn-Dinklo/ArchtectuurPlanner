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

    function getConnectionsBetween(sourceId: string, targetId: string, bothDirections = false) {
        return getPartConnections(sourceId).filter(connection =>
            (connection.source.id === sourceId && connection.target.id === targetId) ||
            (bothDirections && connection.source.id === targetId && connection.target.id === sourceId)
        );
    }

    function getPartConnections(partId: string) {
        return byPart.value.get(partId) ?? [];
    }

    function getConnectionsInto(partId: string) {
        return getPartConnections(partId).filter(connection => connection.target.id === partId);
    }

    function getConnectionsOutOf(partId: string) {
        return getPartConnections(partId).filter(connection => connection.source.id === partId);
    }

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

    function deleteConnection(id: string) {
        return withErrorToast(async () => {
            await api.delete(`/connections/${id}`);
            connections.value = connections.value.filter(connection => connection.id !== id);
            return true;
        });
    }

    function removeWay(connectionId: string) {
        return actionStore.run(() => api.post('/connections/removeWay', { connectionId }));
    }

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
