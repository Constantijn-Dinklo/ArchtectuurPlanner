
<script setup lang="ts">
    import { useSelectedEdgeProjection } from '../../projections/selectedEdge.projection.ts';
    import { useSelectedNodeProjection } from '../../projections/selectedNode.projection.ts';
    import ApplicationDetails from './ApplicationDetails.vue';
    import DatabaseDetails from './DatabaseDetails.vue';
    import ServerDetails from './ServerDetails.vue';
    import TableDetails from './TableDetails.vue';
    import ExternalDetails from './ExternalDetails.vue';
    import ConnectionWarnings from './ConnectionWarnings.vue';
    import EdgeConnectionsDetail from './EdgeConnectionsDetail.vue';
    import ScriptDetails from './ScriptDetails.vue';
    import FileDetails from './FileDetails.vue';
    import EndpointDetails from './EndpointDetails.vue';
    import { computed } from 'vue';
    import { getResourceIcon, getTypeLabel } from '../../types/resource.type';

    const selectedNodeProjection = useSelectedNodeProjection();
    const selectedEdgeProjection = useSelectedEdgeProjection();

    const selectedResource = computed(() =>
        selectedNodeProjection.isNodeSelected() ? selectedNodeProjection.nodeInfo.value?.node : undefined
    );
</script>

<template>
    <div class="detail-panel">
        <template v-if="selectedResource && selectedNodeProjection.nodeInfo.value">
            <ApplicationDetails
                v-if="selectedNodeProjection.nodeInfo.value.node.type === 'application'"
                :key="`application-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :application-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <DatabaseDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'database'"
                :key="`database-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :database-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <ServerDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'server'"
                :key="`server-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :server-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <ExternalDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'external'"
                :key="`external-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :external-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <TableDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'table'"
                :key="`table-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :table-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <ScriptDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'script'"
                :key="`script-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :script-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <FileDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'file'"
                :key="`file-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :file-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <EndpointDetails
                v-else-if="selectedNodeProjection.nodeInfo.value.node.type === 'endpoint'"
                :key="`endpoint-${selectedNodeProjection.nodeInfo.value.node.id}`"
                :endpoint-id="selectedNodeProjection.nodeInfo.value.node.id"
            />

            <template v-else>
                <header class="detail-header">
                    <span class="detail-header-icon"><i :class="getResourceIcon(selectedResource)" /></span>
                    <div class="detail-header-text">
                        <span class="detail-type-label">{{ getTypeLabel(selectedResource.type) }}</span>
                        <h2>{{ selectedNodeProjection.nodeInfo.value.node.name }}</h2>
                    </div>
                </header>
            </template>
        </template>

        <template v-if="selectedEdgeProjection.isEdgeSelected() && selectedEdgeProjection.connectionsInfo.value">
            <header class="detail-header">
                <span class="detail-header-icon"><i class="pi pi-arrow-right-arrow-left" /></span>
                <div class="detail-header-text">
                    <span class="detail-type-label">Connection</span>
                    <h2>
                        {{ selectedEdgeProjection.connectionsInfo.value.sourceName ?? '?' }}
                        →
                        {{ selectedEdgeProjection.connectionsInfo.value.targetName ?? '?' }}
                    </h2>
                </div>
            </header>
            <ConnectionWarnings :warnings="selectedEdgeProjection.connectionsInfo.value.warnings" />
            <EdgeConnectionsDetail
                :source-id="selectedEdgeProjection.connectionsInfo.value.sourceId"
                :target-id="selectedEdgeProjection.connectionsInfo.value.targetId"
                :connection-ids="selectedEdgeProjection.connectionsInfo.value.connections.map(connection => connection.id)"
            />
        </template>

        <div
            v-if="!selectedResource
                && !(selectedEdgeProjection.isEdgeSelected() && selectedEdgeProjection.connectionsInfo.value)"
            class="detail-placeholder"
        >
            <i class="pi pi-mouse" />
            Select a node or connection on the canvas to see its details
        </div>
    </div>
</template>

<!-- Shared styling for the detail components (DatabaseDetails, TableDetails, ServerDetails, ConnectionsDetail) -->
<style>
/* Collapsible sections (v-collapsible): the title toggles everything else in the section */
.collapse-toggle {
    cursor: pointer;
    user-select: none;
}

.collapse-toggle::before {
    content: '';
    flex: 0 0 auto;
    width: 5px;
    height: 5px;
    margin: 0 3px 3px 1px;

    border-right: 1.5px solid #94a3b8;
    border-bottom: 1.5px solid #94a3b8;
    transform: rotate(45deg);

    transition: transform 0.15s ease, margin 0.15s ease;
}

.section-collapsed > .collapse-toggle::before {
    margin-bottom: 0;
    transform: rotate(-45deg);
}

.section-collapsed > :not(.collapse-toggle) {
    display: none !important;
}

.section-collapsed > .collapse-toggle {
    margin-bottom: 0 !important;
}

.detail-panel {
    color: #1e293b;
    font-size: 12px;
}

.detail-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;

    margin: 24px 16px;
    padding: 24px 12px;

    border: 1px dashed #e2e8f0;
    border-radius: 10px;

    color: #94a3b8;
    font-size: 12px;
    text-align: center;
}

.detail-placeholder .pi {
    font-size: 18px;
}

/* Header */

.detail-header {
    display: flex;
    align-items: center;
    gap: 10px;

    padding: 14px 16px 12px;
}

.detail-header-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;

    width: 32px;
    height: 32px;
    border-radius: 8px;

    background: #f1f5f9;
    color: #64748b;
    font-size: 14px;
}

.detail-header-icon.database { background: #ecfdf3; color: #22a35a; }
.detail-header-icon.table { background: #eef2ff; color: #6366f1; }
.detail-header-icon.server { background: #fefce8; color: #ca8a04; }
.detail-header-icon.external { background: #f1f5f9; color: #475569; border: 1px dashed #94a3b8; box-sizing: border-box; }

.detail-header-text {
    flex: 1;
    min-width: 0;
}

.detail-header h2 {
    margin: 1px 0 0;
    overflow: hidden;

    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.detail-type-label {
    color: #94a3b8;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

/* Sections */

.detail-section {
    margin: 0 12px 10px;
    padding: 10px 10px 8px;

    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #ffffff;
}

.detail-section-title {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;

    color: #475569;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

.detail-count {
    padding: 0 6px;
    border-radius: 999px;

    background: #f1f5f9;
    color: #64748b;
    font-size: 10px;
    letter-spacing: normal;
    line-height: 16px;
}

.detail-subtitle {
    margin: 6px 0 2px;

    color: #94a3b8;
    font-size: 11px;
    font-weight: 600;
}

/* Properties (label + value) */

.detail-property {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
}

.detail-property-label {
    width: 70px;
    flex: 0 0 auto;

    color: #64748b;
    font-size: 11px;
}

/* Rows */

.detail-row {
    display: flex;
    align-items: center;
    gap: 6px;

    min-height: 26px;
    padding: 0 2px 0 6px;
    border-radius: 6px;

    transition: background 0.1s ease;
}

.detail-row:hover {
    background: #f1f5f9;
}

.detail-row-icon {
    color: #94a3b8;
    font-size: 10px;
}

.detail-row-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    white-space: nowrap;
    text-overflow: ellipsis;
}

.detail-delete-button {
    flex: 0 0 auto;
    width: 20px;
    height: 20px;
    padding: 0;

    border: 0;
    border-radius: 5px;
    background: transparent;

    color: #94a3b8;
    font-size: 13px;
    line-height: 1;
    cursor: pointer;

    opacity: 0;
    transition: opacity 0.1s ease, background 0.1s ease, color 0.1s ease;
}

.detail-row:hover .detail-delete-button {
    opacity: 1;
}

.detail-delete-button:hover {
    background: #fee2e2;
    color: #dc2626;
}

.detail-empty {
    padding: 3px 6px;

    color: #94a3b8;
    font-size: 11px;
    font-style: italic;
}

/* Inputs */

.detail-input,
.detail-select {
    flex: 1;
    min-width: 0;
    height: 28px;
    box-sizing: border-box;
    padding: 0 8px;

    border: 1px solid #e2e8f0;
    border-radius: 6px;
    outline: none;
    background: #ffffff;

    color: #1e293b;
    font: inherit;

    transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.detail-input:focus,
.detail-select:focus {
    border-color: #a5b4fc;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
}

.detail-add-row {
    display: flex;
    gap: 4px;
    margin-top: 6px;
}

.detail-add-row .detail-input {
    border-style: dashed;
}

.detail-add-row .detail-input:focus {
    border-style: solid;
}

.detail-add-button {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;

    width: 28px;
    height: 28px;

    border: 0;
    border-radius: 6px;
    background: #4f46e5;

    color: #ffffff;
    font-size: 11px;
    cursor: pointer;
}

.detail-add-button:hover {
    background: #4338ca;
}

.detail-add-button:disabled {
    cursor: default;
    opacity: 0.4;
}

/* Compact PrimeVue select */

.detail-prime-select.p-select {
    width: 100%;
    height: 28px;
    margin-top: 6px;

    border: 1px dashed #e2e8f0;
    border-radius: 6px;
    box-shadow: none;
}

.detail-prime-select.p-select:hover {
    border-color: #cbd5e1;
    background: #f8fafc;
}

/* .p-select as well, to win from the small size of PrimeVue, which is loaded after this */
.detail-prime-select.p-select .p-select-label {
    padding: 0 8px;

    color: #64748b;
    font-size: 12px;
    line-height: 26px;
}

.detail-prime-select.p-select .p-select-dropdown {
    width: 26px;
    color: #94a3b8;
}

.detail-prime-select.p-select .p-select-dropdown .p-icon {
    width: 10px;
    height: 10px;
}
</style>
