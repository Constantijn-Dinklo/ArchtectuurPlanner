<script setup lang="ts">
    import { vCollapsible } from '../../directives/collapsible';
    import { computed, ref } from 'vue';
    import { useSelectedNodeProjection } from '../../projections/selectedNode.projection';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { DATABASE_ENGINES } from '../../types/resource.type';

    import ConnectionsDetail from '../ConnectionsDetail.vue';
    import EndpointsSection from './EndpointsSection.vue';

    const selectedNodeProjection = useSelectedNodeProjection();
    const resourceStore = useResourceStore();

    const newTableName = ref('');

    const database = computed(() => selectedNodeProjection.nodeInfo.value?.node);
    const tables = computed(() => database.value ? resourceStore.getChildren(database.value.id, 'table') : []);

    function onEngineChange() {
        if(!database.value) { return }
        resourceStore.updateResource(database.value.id, { engine: database.value.engine })
    }

    function createTable(databaseId: string) {
        if(!newTableName.value.trim()) { return }
        resourceStore.createResource('table', newTableName.value.trim(), { parentId: databaseId });
        newTableName.value = '';
    }

    // Scripts that used the table stay connected to its database
    function deleteTable(tableId: string) {
        resourceStore.deleteResource(tableId);
    }

</script>

<template>
    <div v-if="database">
        <header class="detail-header">
            <span class="detail-header-icon database"><i class="pi pi-database" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">Database</span>
                <h2>{{ database.name }}</h2>
            </div>
        </header>

        <section v-collapsible class="detail-section">
            <div class="detail-section-title">Properties</div>

            <label class="detail-property">
                <span class="detail-property-label">Engine</span>
                <select
                    v-model="database.engine"
                    class="detail-select"
                    @change="onEngineChange"
                >
                    <optgroup
                        v-for="group in DATABASE_ENGINES"
                        :key="group.label"
                        :label="group.label"
                    >
                        <option
                            v-for="engine in group.engines"
                            :key="engine"
                            :value="engine"
                        >
                            {{ engine }}
                        </option>
                    </optgroup>
                </select>
            </label>
        </section>

        <section v-collapsible class="detail-section">
            <div class="detail-section-title">
                <span>Tables</span>
                <span class="detail-count">{{ tables.length }}</span>
            </div>

            <div
                v-if="!tables.length"
                class="detail-empty"
            >
                No tables
            </div>

            <div
                v-for="table in tables"
                :key="table.id"
                class="detail-row"
            >
                <i class="pi pi-table detail-row-icon" />
                <span class="detail-row-name">{{ table.name }}</span>
                <button
                    type="button"
                    class="detail-delete-button"
                    title="Delete table"
                    @click="deleteTable(table.id)"
                >
                    ×
                </button>
            </div>

            <div class="detail-add-row">
                <input
                    v-model="newTableName"
                    type="text"
                    class="detail-input"
                    placeholder="+ New table"
                    @keyup.enter="createTable(database.id)"
                />
                <button
                    type="button"
                    class="detail-add-button"
                    title="Add table"
                    :disabled="!newTableName.trim()"
                    @click="createTable(database.id)"
                >
                    <i class="pi pi-plus" />
                </button>
            </div>
        </section>

        <EndpointsSection
            :resource-id="database.id"
            resource-type="database"
        />

        <ConnectionsDetail
            v-if="selectedNodeProjection.nodeInfo.value"
            :connections="selectedNodeProjection.nodeInfo.value.connections"
        />
    </div>
</template>
