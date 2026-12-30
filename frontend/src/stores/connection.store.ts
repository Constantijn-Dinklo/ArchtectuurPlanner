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
            add(connection.sourceResource.id, connection);
            if (connection.targetResource.id !== connection.sourceResource.id) add(connection.targetResource.id, connection);
        }
        return map;
    });

    function getConnection(id: string | null | undefined) {
        return id ? byId.value.get(id) : undefined;
    }

    function getConnectionsBetween(sourceResourceId: string, targetResourceId: string, bothDirections = false) {
        return getPartConnections(sourceResourceId).filter(connection =>
            (connection.sourceResource.id === sourceResourceId && connection.targetResource.id === targetResourceId) ||
            (bothDirections && connection.sourceResource.id === targetResourceId && connection.targetResource.id === sourceResourceId)
        );
    }

    function getPartConnections(partId: string) {
        return byPart.value.get(partId) ?? [];
    }

    function getConnectionsInto(partId: string) {
        return getPartConnections(partId).filter(connection => connection.targetResource.id === partId);
    }

    function getConnectionsOutOf(partId: string) {
        return getPartConnections(partId).filter(connection => connection.sourceResource.id === partId);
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

    function connectParts(sourceResourceId: string, targetResourceId: string) {
        return withErrorToast(async () => {
            const res = await api.post<Connection>('/connections/connect', { sourceResourceId, targetResourceId });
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

    function removeOneConnection(connectionId: string) {
        return actionStore.run(() => api.post('/connections/removeOne', { connectionId }));
    }

    function disconnect(sourceResourceId: string, targetResourceId: string) {
        return actionStore.run(() => api.post('/connections/disconnect', { sourceResourceId, targetResourceId }));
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
        removeOneConnection,
        disconnect
    };
});
