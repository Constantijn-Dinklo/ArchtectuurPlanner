<script setup lang="ts">
    import { computed } from 'vue';
    import { Handle, Position, type NodeProps } from '@vue-flow/core';
    import type { ApplicationNodeData } from '../../types/application.types';
    import type { InformationItem } from '../../types/resource.type';
    import { useInformationDragService } from '../../services/informationDrag.service';
    import { useOutputUsageService } from '../../services/outputUsage.service';
    import { useInformationTransferService } from '../../services/informationTransfer.service';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import ComponentRows from './ComponentRows.vue';
    import NodeInformationItem from './NodeInformationItem.vue';

    const props = defineProps<NodeProps<ApplicationNodeData>>();

    const informationDragService = useInformationDragService();
    const outputUsageService = useOutputUsageService();
    const informationTransferService = useInformationTransferService();
    const resourceStore = useResourceStore();

    // A warning when the input comes from another application without an api url that sends it
    function getInputMark(item: InformationItem) {
        const sourceId = informationTransferService.getUnsentInputSource(props.data.resourceId, item.informationId);
        if (!sourceId) return undefined;
        return {
            tone: 'not-sent' as const,
            title: `Sent from ${resourceStore.getResource(sourceId)?.name ?? 'another application'} without an API url or other connection that carries it`
        };
    }

    function getOutputMark(item: InformationItem) {
        const isUnused = item.entries.every(entry => outputUsageService.isUnusedEntry(props.data.resourceId, entry));
        return isUnused ? { tone: 'unused' as const, title: 'Not used by any other resource' } : undefined;
    }

    const hasInformation = computed(() => !!props.data.inputs || !!props.data.outputs);

    const columns = computed(() => [
        { dataSection: 'input' as const, title: 'Inputs', items: props.data.inputs ?? [], markOf: getInputMark },
        { dataSection: 'output' as const, title: 'Outputs', items: props.data.outputs ?? [], markOf: getOutputMark }
    ]);

    // Dropped next to the objects: out of its object, or from the input to the output
    function onColumnDragOver(event: DragEvent, dataSection: 'input' | 'output') {
        if (informationDragService.canDrop(props.data.resourceId, dataSection)) event.preventDefault();
    }
</script>

<template>
    <div class="application-node">
        <!-- Top and bottom connection points. They come before the handles of the component rows: an edge without
             a handle id attaches to the first handle of the node -->
        <Handle
            type="target"
            :position="Position.Top"
        />
        <Handle
            type="source"
            :position="Position.Bottom"
        />

        <header
            class="application-header"
            :class="{
                'has-information': hasInformation,
                'has-website': props.data.websiteHref
            }"
        >
            <span class="application-icon">
                <svg viewBox="0 0 16 16" aria-hidden="true">
                    <rect x="2" y="2.5" width="12" height="11" rx="2" />
                    <path d="M2 5.5h12" />
                    <circle cx="4" cy="4" r="0.4" />
                    <circle cx="5.5" cy="4" r="0.4" />
                </svg>
            </span>

            <span class="application-name">
                {{ props.data.label }}
            </span>

            <!-- Opens the website without selecting the node -->
            <a
                v-if="props.data.websiteHref"
                :href="props.data.websiteHref"
                target="_blank"
                rel="noopener noreferrer"
                draggable="false"
                class="website-link nodrag"
                title="Open the website"
                @click.stop
            >
                <i class="pi pi-external-link" />
            </a>
        </header>

        <div v-if="hasInformation" class="information-container">
            <div
                v-for="column in columns"
                :key="column.dataSection"
                class="information-column"
                :class="{ 'output-column': column.dataSection === 'output' }"
                @dragover="onColumnDragOver($event, column.dataSection)"
                @drop.prevent="informationDragService.drop(props.data.resourceId, column.dataSection)"
            >
                <div class="information-title">
                    <span class="title-dot" />
                    {{ column.title }}
                </div>

                <NodeInformationItem
                    v-for="item in column.items"
                    :key="item.key"
                    :item="item"
                    :mark-of="column.markOf"
                    :drag-in="{ resourceId: props.data.resourceId, dataSection: column.dataSection }"
                />
            </div>
        </div>

        <!-- The scripts that run in the application and its endpoints, each resource section with its rows, from the
             database level on -->
        <ComponentRows
            v-for="section in props.data.components ?? []"
            :key="section.name"
            :components="section.rows"
            :title="section.label"
        />

    </div>
</template>

<style>
.vue-flow__node-application {
    box-sizing: border-box;
    min-width: 110px;

    border: 1px solid #dbe3ee;
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);

    transition: box-shadow 0.15s ease, border-color 0.15s ease;
}

.vue-flow__node-application:hover {
    border-color: #c3cfde;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.1);
}

.vue-flow__node-application.selected {
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
}
</style>

<style scoped>
/* Fill the whole Vue Flow node, so the border follows the node size */
.application-node {
    box-sizing: border-box;
    width: 100%;
    min-height: 100%;

    color: #1e293b;
}


/* Header */

.application-header {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;

    padding: 7px 10px;

    font-size: var(--canvas-type-container-title);
}

.application-header.has-information {
    justify-content: flex-start;
    padding: 4px 6px;

    border-bottom: 1px solid #eef2f7;
    border-radius: 7px 7px 0 0;
    background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);

    font-size: var(--canvas-type-node-title);
}

/* Room for the website link, so a long name stops before it */
.application-header.has-website {
    position: relative;
    padding-right: 2em;
}

.website-link {
    position: absolute;
    top: 50%;
    right: 0.4em;
    display: inline-flex;
    align-items: center;
    justify-content: center;

    width: 1.4em;
    height: 1.4em;
    border-radius: 0.3em;

    color: #3b82f6;
    text-decoration: none;
    transform: translateY(-50%);
}

.website-link .pi {
    font-size: 0.8em;
}

.website-link:hover {
    background: #dbeafe;
    color: #1d4ed8;
}

.application-icon {
    display: inline-flex;
    flex: 0 0 auto;
    width: 1.1em;
    height: 1.1em;
}

.application-icon svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: #3b82f6;
    stroke-width: 1.4;
}

.application-icon circle {
    fill: #3b82f6;
}

.application-name {
    min-width: 0;
    overflow: hidden;

    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
}


/* Information table */

.information-container {
    display: flex;
    flex: 1;
    width: 100%;
    padding: 3px 0 4px;
}

.information-column {
    width: 50%;
    min-width: 0;
    padding: 0 4px;

    font-size: var(--canvas-type-detail-text);
    line-height: 1.2;
}

.output-column {
    border-left: 1px solid #eef2f7;
}

.information-title {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    margin-bottom: 3px;

    color: #64748b;
    font-size: var(--canvas-type-detail-meta);
    font-weight: 700;
    letter-spacing: 0.08em;
    line-height: 1.2;
    text-transform: uppercase;
}

.title-dot {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: #3b82f6;
}

.output-column .title-dot {
    background: #f59e0b;
}

</style>
