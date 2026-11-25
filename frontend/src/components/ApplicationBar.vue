<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { useApiStore, type Api } from '../stores/api.store';
import { useConnectionStore } from '../stores/connection.store';
import { useResourceStore } from '../stores/resources/resource.store';

const resourceStore = useResourceStore();
const applications = computed(() => resourceStore.getByType('application'));

const apiStore = useApiStore();

const newApplicationName = ref('');
const expanded = ref(true);

// Focuses the url input as soon as it appears
const vFocus = { mounted: (el: HTMLElement) => el.focus() };

const tempApplicationId = ref<string | null>(null);

const connectionStore = useConnectionStore();

// The API urls of an application start hidden and can be shown per application
const expandedApplications = ref<Set<string>>(new Set());

function toggleApplication(applicationId: string) {
    const expanded = new Set(expandedApplications.value);
    if (expanded.has(applicationId)) {
        expanded.delete(applicationId);
    } else {
        expanded.add(applicationId);
    }
    expandedApplications.value = expanded;
}

// An API url that no API connection uses is shown as a warning
function isApiUsed(apiId: string) {
    return connectionStore.connections.some(connection => connection.kind === 'api' && connection.apiId === apiId);
}

function getUnusedApiCount(applicationId: string) {
    return apiStore.getApplicationApis(applicationId).filter(api => !isApiUsed(api.id)).length;
}
const tempUrl = ref<string | null>(null);

onMounted(() => {
    resourceStore.fetchResources();
    apiStore.fetchApis();
});

function addApplication(){
    if(!newApplicationName.value.trim()) return;
    resourceStore.createResource('application', newApplicationName.value.trim());
    newApplicationName.value = ''
}

function removeApplication(id: string){
    resourceStore.deleteResource(id);
}

function addTempApi(applicationId: string) {
    // Show the urls of the application, so the new one appears where it belongs
    expandedApplications.value = new Set([...expandedApplications.value, applicationId]);
    tempApplicationId.value = applicationId;
    tempUrl.value = '';
}

function commitApi() {
    if(tempApplicationId.value && tempUrl.value) { 
        apiStore.commitApi(tempApplicationId.value, tempUrl.value);    
    }
    tempApplicationId.value = null;
    tempUrl.value = null;
}

function updateApi(api: Api) {
    apiStore.updateApi(api.id, api);
}

function deleteApi(id: string) {
    apiStore.deleteApi(id);
}
</script>

<template>
    <section class="sidebar-section">
        <button
            type="button"
            class="sidebar-section-header"
            @click="expanded = !expanded"
        >
            <span class="sidebar-section-icon application"><i class="pi pi-desktop" /></span>
            <span class="sidebar-section-title">Applications</span>
            <span class="sidebar-section-count">{{ applications.length }}</span>
            <i class="pi pi-chevron-right sidebar-section-chevron" :class="{ expanded }" />
        </button>

        <div v-if="expanded" class="sidebar-section-body">
            <div class="sidebar-add-row">
                <input
                    v-model="newApplicationName"
                    type="text"
                    class="sidebar-input"
                    placeholder="New application"
                    @keyup.enter="addApplication"
                />
                <button
                    type="button"
                    class="sidebar-add-button"
                    title="Add application"
                    :disabled="!newApplicationName.trim()"
                    @click="addApplication"
                >
                    <i class="pi pi-plus" />
                </button>
            </div>

            <div v-if="!applications.length" class="sidebar-empty">
                No applications yet
            </div>

            <ul class="sidebar-list">
                <li v-for="application in applications" :key="application.id">
                    <div class="sidebar-item">
                        <button
                            v-if="apiStore.getApplicationApis(application.id).length"
                            type="button"
                            class="sidebar-expand-button"
                            :class="{ expanded: expandedApplications.has(application.id) }"
                            :title="expandedApplications.has(application.id) ? 'Hide API urls' : 'Show API urls'"
                            @click="toggleApplication(application.id)"
                        >
                            <i class="pi pi-chevron-right" />
                        </button>
                        <span v-else class="sidebar-expand-spacer" />

                        <span class="sidebar-item-name">{{ application.name }}</span>

                        <!-- Also visible while the API urls are hidden -->
                        <span
                            v-if="getUnusedApiCount(application.id)"
                            class="sidebar-warning-badge"
                            :title="`${getUnusedApiCount(application.id)} API url(s) not used in any API connection`"
                        >
                            <i class="pi pi-exclamation-triangle" />
                            {{ getUnusedApiCount(application.id) }}
                        </span>

                        <span class="sidebar-item-actions">
                            <button
                                type="button"
                                class="sidebar-icon-button"
                                title="Add API url"
                                @click="addTempApi(application.id)"
                            >
                                <i class="pi pi-link" />
                            </button>
                            <button
                                type="button"
                                class="sidebar-icon-button danger"
                                title="Delete application"
                                @click="removeApplication(application.id)"
                            >
                                <i class="pi pi-trash" />
                            </button>
                        </span>
                    </div>

                    <ul
                        v-if="(expandedApplications.has(application.id) && apiStore.getApplicationApis(application.id).length) || tempApplicationId === application.id"
                        class="sidebar-sublist"
                    >
                        <li
                            v-for="api in expandedApplications.has(application.id) ? apiStore.getApplicationApis(application.id) : []"
                            :key="api.id"
                            class="sidebar-item"
                            :class="{ warning: !isApiUsed(api.id) }"
                            :title="isApiUsed(api.id) ? undefined : 'Not used in any API connection or script'"
                        >
                            <i class="pi pi-globe sidebar-sub-icon" />
                            <span class="sidebar-item-name" :title="api.url">{{ api.url }}</span>

                            <label class="sidebar-checkbox" title="Requires authentication">
                                <input v-model="api.hasAuthentication" type="checkbox" @change="updateApi(api)"/>
                                Auth
                            </label>

                            <span class="sidebar-item-actions">
                                <button
                                    type="button"
                                    class="sidebar-icon-button danger"
                                    title="Delete API url"
                                    @click="deleteApi(api.id)"
                                >
                                    <i class="pi pi-times" />
                                </button>
                            </span>
                        </li>
                        <li v-if="tempApplicationId === application.id" class="sidebar-item">
                            <input
                                v-model="tempUrl"
                                v-focus
                                class="sidebar-input"
                                placeholder="Enter url"
                                @keyup.enter="($event.target as HTMLInputElement).blur()"
                                @blur="commitApi()"
                            />
                        </li>
                    </ul>
                </li>
            </ul>
        </div>
    </section>
</template>