<script setup lang="ts">
    import { vCollapsible } from '../../directives/collapsible';
    import { computed } from 'vue';
    import { useConnectionStore } from '../../stores/connection.store';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { DATABASE_ENGINES } from '../../types/resource.type';

    import ConnectionsDetail from './ConnectionsDetail.vue';
    import ResourceSection from './ResourceSection.vue';

    const props = defineProps<{
        databaseId: string;
    }>();

    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();

    const database = computed(() => resourceStore.getResource(props.databaseId));
    // The connections of the database, in either direction
    const connections = computed(() => connectionStore.getPartConnections(props.databaseId));

    function onEngineChange() {
        if(!database.value) { return }
        resourceStore.updateResource(database.value.id, { engine: database.value.engine })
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

        <!-- Its tables -->
        <ResourceSection :resource-id="database.id" section="tables" />

        <ConnectionsDetail :connections="connections" />
    </div>
</template>
