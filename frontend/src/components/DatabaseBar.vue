<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { useResourceStore } from '../stores/resources/resource.store';

const resourceStore = useResourceStore();
const databases = computed(() => resourceStore.getByType('database'));

const newDatabaseName = ref('');
const expanded = ref(true);

onMounted(() => {
    resourceStore.fetchResources();
});

function addDatabase() {
    if(!newDatabaseName.value.trim()) return;
    resourceStore.createResource('database', newDatabaseName.value.trim());
    newDatabaseName.value = ''
}

// Its tables are inside it and go with it
function removeDatabase(id: string) {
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
            <span class="sidebar-section-icon database"><i class="pi pi-database" /></span>
            <span class="sidebar-section-title">Databases</span>
            <span class="sidebar-section-count">{{ databases.length }}</span>
            <i class="pi pi-chevron-right sidebar-section-chevron" :class="{ expanded }" />
        </button>

        <div v-if="expanded" class="sidebar-section-body">
            <div class="sidebar-add-row">
                <input
                    v-model="newDatabaseName"
                    type="text"
                    class="sidebar-input"
                    placeholder="New database"
                    @keyup.enter="addDatabase"
                />
                <button
                    type="button"
                    class="sidebar-add-button"
                    title="Add database"
                    :disabled="!newDatabaseName.trim()"
                    @click="addDatabase"
                >
                    <i class="pi pi-plus" />
                </button>
            </div>

            <div v-if="!databases.length" class="sidebar-empty">
                No databases yet
            </div>

            <ul class="sidebar-list">
                <li
                    v-for="database in databases"
                    :key="database.id"
                    class="sidebar-item"
                >
                    <span class="sidebar-item-name">{{ database.name }}</span>

                    <span class="sidebar-item-actions">
                        <button
                            type="button"
                            class="sidebar-icon-button danger"
                            title="Delete database"
                            @click="removeDatabase(database.id)"
                        >
                            <i class="pi pi-trash" />
                        </button>
                    </span>
                </li>
            </ul>
        </div>
    </section>
</template>