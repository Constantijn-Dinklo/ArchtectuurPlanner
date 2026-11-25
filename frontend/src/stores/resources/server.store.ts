import { defineStore } from "pinia";
import { computed } from "vue";

import type { BaseResource } from "../../types/resource.type";
import { useResourceStore } from "./resource.store";

export interface Server extends BaseResource {
    type: 'server';
    ip?: string;
    // The resources inside the server: the ones that have it as their parent
    entityIds: string[];
}

// The servers among the resources
export const useServerStore = defineStore('server', () => {
    const resourceStore = useResourceStore();

    const servers = computed<Server[]>(() => resourceStore.resources
        .filter(resource => resource.type === 'server')
        .map(resource => ({
            id: resource.id,
            name: resource.name,
            type: 'server',
            ip: resource.ip,
            entityIds: resourceStore.getChildren(resource.id).map(child => child.id)
        }))
    );

    function fetchServers() {
        return resourceStore.fetchResources();
    }

    function createServer(name: string) {
        return resourceStore.createResource('server', name);
    }

    function updateServer(id: string, patch: Partial<Pick<Server, 'name' | 'ip'>>) {
        return resourceStore.updateResource(id, patch);
    }

    function deleteServer(serverId: string) {
        return resourceStore.deleteResource(serverId);
    }

    // The resource goes into the server
    function addServerEntityId(serverId: string, entityId: string) {
        return resourceStore.setParent(entityId, serverId);
    }

    // The list of the server was changed in place (a resource replaced by another one): what left it goes out of the
    // server, what came in goes into it
    async function updateServerEntityIds(serverId: string) {
        const server = servers.value.find((server) => server.id === serverId);
        if(!server) return;
        const wanted = new Set(server.entityIds);
        const current = resourceStore.getChildren(serverId).map(child => child.id);
        for(const id of current.filter(id => !wanted.has(id))) await resourceStore.setParent(id, null);
        for(const id of [...wanted].filter(id => !current.includes(id))) await resourceStore.setParent(id, serverId);
    }

    function removeServerEntityIds(serverId: string, entityIndex: number) {
        const server = servers.value.find((server) => server.id === serverId);
        const entityId = server?.entityIds[entityIndex];
        if(!entityId) return;
        return resourceStore.setParent(entityId, null);
    }

    return { servers, fetchServers, createServer, updateServer, deleteServer, addServerEntityId, updateServerEntityIds, removeServerEntityIds }
});
