<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useResourceStore } from '../stores/resources/resource.store';

const resourceStore = useResourceStore();
const fileLocations = computed(() => resourceStore.getByType('fileLocation'));

const newFileLocation = ref('');
const expanded = ref(true);

onMounted(() => {
    resourceStore.fetchResources();
});

function addFileLocation() {
    if(!newFileLocation.value.trim()) return;
    resourceStore.createResource('fileLocation', newFileLocation.value.trim());
    newFileLocation.value = '';
}

// Its files and scripts go with it
function removeFileLocation(id: string) {
    resourceStore.deleteResource(id);
}

</script>

<template>
    <section class="sidebar-section">
        <button
            type="button"
            class="sidebar-section-header"
            @click="expanded = !expanded"
        >
            <span class="sidebar-section-icon file-location"><i class="pi pi-folder" /></span>
            <span class="sidebar-section-title">File Locations</span>
            <span class="sidebar-section-count">{{ fileLocations.length }}</span>
            <i class="pi pi-chevron-right sidebar-section-chevron" :class="{ expanded }" />
        </button>

        <div v-if="expanded" class="sidebar-section-body">
            <div class="sidebar-add-row">
                <input
                    v-model="newFileLocation"
                    type="text"
                    class="sidebar-input"
                    placeholder="New file location"
                    @keyup.enter="addFileLocation"
                />
                <button
                    type="button"
                    class="sidebar-add-button"
                    title="Add file location"
                    :disabled="!newFileLocation.trim()"
                    @click="addFileLocation"
                >
                    <i class="pi pi-plus" />
                </button>
            </div>

            <div v-if="!fileLocations.length" class="sidebar-empty">
                No file locations yet
            </div>

            <ul class="sidebar-list">
                <li
                    v-for="fileLocation in fileLocations"
                    :key="fileLocation.id"
                    class="sidebar-item"
                >
                    <span class="sidebar-item-name">{{ fileLocation.name }}</span>

                    <span class="sidebar-item-actions">
                        <button
                            type="button"
                            class="sidebar-icon-button danger"
                            title="Delete file location"
                            @click="removeFileLocation(fileLocation.id)"
                        >
                            <i class="pi pi-trash" />
                        </button>
                    </span>
                </li>
            </ul>
        </div>
    </section>
</template>