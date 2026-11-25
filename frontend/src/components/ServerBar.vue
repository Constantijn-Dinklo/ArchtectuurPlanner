<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useResourceStore } from '../stores/resources/resource.store';
import { getChildTypes, getResourceIcon } from '../types/resource.type';

const resourceStore = useResourceStore();
const servers = computed(() => resourceStore.getByType('server'));
// What a server can hold: the types the type table allows in it
const placeable = computed(() => resourceStore.getByType(...getChildTypes('server')));

const newServerName = ref('');
const expanded = ref(true);

const tempServerId = ref<string | null>(null);
const tempId = ref('');

onMounted(() => {
    resourceStore.fetchResources();
});

function addServer() {
    if(!newServerName.value.trim()) return;
    resourceStore.createResource('server', newServerName.value.trim());
    newServerName.value = '';
}

// Refused while resources are inside it
function removeServer(serverId: string) {
    resourceStore.deleteResource(serverId);
}

// The resources of a server start hidden and can be shown per server
const expandedServers = ref<Set<string>>(new Set());

function toggleServer(serverId: string) {
    const expanded = new Set(expandedServers.value);
    if (expanded.has(serverId)) {
        expanded.delete(serverId);
    } else {
        expanded.add(serverId);
    }
    expandedServers.value = expanded;
}

function addTempEntity(serverId: string) {
    // Show the resources of the server, so the new one appears where it belongs
    expandedServers.value = new Set([...expandedServers.value, serverId]);
    tempServerId.value = serverId;
    tempId.value = '';
}

// The resource goes into the server
function addEntity(serverId: string) {
    if (tempId.value) resourceStore.setParent(tempId.value, serverId);

    tempServerId.value = null;
    tempId.value = '';
}

// Another resource takes the place of one in the server: the first goes out of it, the other into it
async function replaceEntity(serverId: string, currentId: string, event: Event) {
    const newId = (event.target as HTMLSelectElement).value;
    if (!newId || newId === currentId) return;
    await resourceStore.setParent(currentId, null);
    await resourceStore.setParent(newId, serverId);
}

function removeEntity(entityId: string) {
    resourceStore.setParent(entityId, null);
}

</script>

<template>
    <section class="sidebar-section">
        <button
            type="button"
            class="sidebar-section-header"
            @click="expanded = !expanded"
        >
            <span class="sidebar-section-icon server"><i class="pi pi-server" /></span>
            <span class="sidebar-section-title">Servers</span>
            <span class="sidebar-section-count">{{ servers.length }}</span>
            <i class="pi pi-chevron-right sidebar-section-chevron" :class="{ expanded }" />
        </button>

        <div v-if="expanded" class="sidebar-section-body">
            <div class="sidebar-add-row">
                <input
                    v-model="newServerName"
                    type="text"
                    class="sidebar-input"
                    placeholder="New server"
                    @keyup.enter="addServer"
                />
                <button
                    type="button"
                    class="sidebar-add-button"
                    title="Add server"
                    :disabled="!newServerName.trim()"
                    @click="addServer"
                >
                    <i class="pi pi-plus" />
                </button>
            </div>

            <div v-if="!servers.length" class="sidebar-empty">
                No servers yet
            </div>

            <ul class="sidebar-list">
                <li v-for="server in servers" :key="server.id">
                    <div class="sidebar-item">
                        <button
                            v-if="resourceStore.getChildren(server.id).length"
                            type="button"
                            class="sidebar-expand-button"
                            :class="{ expanded: expandedServers.has(server.id) }"
                            :title="expandedServers.has(server.id) ? 'Hide resources' : 'Show resources'"
                            @click="toggleServer(server.id)"
                        >
                            <i class="pi pi-chevron-right" />
                        </button>
                        <span v-else class="sidebar-expand-spacer" />

                        <span class="sidebar-item-name">{{ server.name }}</span>

                        <span class="sidebar-item-actions">
                            <button
                                type="button"
                                class="sidebar-icon-button"
                                title="Add a resource to the server"
                                @click="addTempEntity(server.id)"
                            >
                                <i class="pi pi-plus" />
                            </button>
                            <button
                                type="button"
                                class="sidebar-icon-button danger"
                                title="Delete server"
                                @click="removeServer(server.id)"
                            >
                                <i class="pi pi-trash" />
                            </button>
                        </span>
                    </div>

                    <ul
                        v-if="(expandedServers.has(server.id) && resourceStore.getChildren(server.id).length) || tempServerId === server.id"
                        class="sidebar-sublist"
                    >
                        <li
                            v-for="entity in expandedServers.has(server.id) ? resourceStore.getChildren(server.id) : []"
                            :key="entity.id"
                            class="sidebar-item"
                        >
                            <i :class="getResourceIcon(entity)" class="sidebar-sub-icon" />
                            <select
                                :value="entity.id"
                                class="sidebar-select"
                                @change="replaceEntity(server.id, entity.id, $event)"
                            >
                                <option
                                    v-for="resource in placeable"
                                    :key="resource.id"
                                    :value="resource.id"
                                    :disabled="resource.parentId === server.id && resource.id !== entity.id"
                                >
                                    {{ resource.name }}
                                </option>
                            </select>
                            <span class="sidebar-item-actions">
                                <button
                                    type="button"
                                    class="sidebar-icon-button danger"
                                    title="Take it out of the server"
                                    @click="removeEntity(entity.id)"
                                >
                                    <i class="pi pi-times" />
                                </button>
                            </span>
                        </li>
                        <li v-if="tempServerId === server.id" class="sidebar-item">
                            <i class="pi pi-plus sidebar-sub-icon" />
                            <select
                                v-model="tempId"
                                class="sidebar-select"
                                @change="addEntity(server.id)"
                            >
                                <option value="">Select a resource</option>
                                <option
                                    v-for="resource in placeable"
                                    :key="resource.id"
                                    :value="resource.id"
                                    :disabled="resource.parentId === server.id"
                                >
                                    {{ resource.name }}
                                </option>
                            </select>
                        </li>
                    </ul>
                </li>
            </ul>
        </div>
    </section>
</template>