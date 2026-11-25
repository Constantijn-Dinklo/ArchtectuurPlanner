<script setup lang="ts">
    import { vCollapsible } from '../../directives/collapsible';
    import { computed } from 'vue';
    import { useSelectedNodeProjection } from '../../projections/selectedNode.projection';
    import { useResourceStore } from '../../stores/resources/resource.store';

    const selectedNodeProjection = useSelectedNodeProjection();
    const resourceStore = useResourceStore();

    const server = computed(() => selectedNodeProjection.nodeInfo.value?.node);

    function onIPChange(){
        if(!server.value) { return }
        resourceStore.updateResource(server.value.id, { ip: server.value.ip });
    }
</script>

<template>
    <div v-if="server">
        <header class="detail-header">
            <span class="detail-header-icon server"><i class="pi pi-server" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">Server</span>
                <h2>{{ server.name }}</h2>
            </div>
        </header>

        <section v-collapsible class="detail-section">
            <div class="detail-section-title">Properties</div>

            <label class="detail-property">
                <span class="detail-property-label">IP address</span>
                <input
                    v-model="server.ip"
                    type="text"
                    class="detail-input"
                    placeholder="0.0.0.0"
                    @change="onIPChange"
                />
            </label>
        </section>
    </div>
</template>