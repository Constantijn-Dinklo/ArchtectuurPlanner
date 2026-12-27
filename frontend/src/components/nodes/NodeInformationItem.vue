<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { useInformationDragService } from '../../services/informationDrag.service';
    import { getProblemsText, getWorstSeverity } from '../../services/informationProblems.service';
    import type { InformationProblem } from '../../types/informationProblem.types';
    import type { DataSection, InformationItem } from '../../types/resource.type';

    // A field or object inside a node on the canvas. An object opens to show what is in it, with the same component.
    // With dragIn it can be dragged, and an object takes what is dropped on it
    const props = defineProps<{
        item: InformationItem;
        // What is wrong with it: shown in the colour of the worst. Without it, it has no colour (a script, an endpoint)
        problemsOf?: (item: InformationItem) => InformationProblem[];
        // The data section it is in, when it can be dragged
        dragIn?: { resourceId: string, dataSection: DataSection };
        nested?: boolean;
    }>();

    const informationDragService = useInformationDragService();

    const problems = computed(() => props.problemsOf?.(props.item) ?? []);
    const severity = computed(() => getWorstSeverity(problems.value));
    const problemsText = computed(() => getProblemsText(problems.value));
    const expanded = ref(false);
    const isDropTarget = ref(false);

    function onDragStart(event: DragEvent) {
        if (!props.dragIn) return;
        informationDragService.start({ ...props.dragIn, item: props.item });
        if (!event.dataTransfer) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', props.item.name);
    }

    // A drop handler that took it already ended the drag. Released outside the node, it leaves the object it was in
    function onDragEnd(event: DragEvent) {
        const node = (event.target as HTMLElement).closest('.vue-flow__node');
        const rect = node?.getBoundingClientRect();
        const isInside = !rect || (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
        if (isInside) informationDragService.end();
        else informationDragService.dropOutside();
    }

    function onDragOver(event: DragEvent) {
        if (!props.dragIn || !informationDragService.canDrop(props.dragIn.resourceId, props.dragIn.dataSection, props.item)) return;
        event.preventDefault();
        isDropTarget.value = true;
    }

    function onDragLeave(event: DragEvent) {
        if ((event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) return;
        isDropTarget.value = false;
    }

    function onDrop() {
        isDropTarget.value = false;
        if (props.dragIn) informationDragService.drop(props.dragIn.resourceId, props.dragIn.dataSection, props.item);
    }
</script>

<template>
    <div
        v-if="item.kind === 'object'"
        class="information-object"
        :class="[severity, { 'drop-target': isDropTarget }]"
        :title="problemsText"
        @dragover.stop="onDragOver"
        @dragleave="onDragLeave"
        @drop.prevent.stop="onDrop"
    >
        <div
            class="information-object-row nodrag"
            :draggable="!!dragIn"
            @click.stop="expanded = !expanded"
            @dragstart.stop="onDragStart"
            @dragend="onDragEnd"
        >
            <span class="expand-icon" :class="{ expanded }">
                <svg viewBox="0 0 8 8" aria-hidden="true">
                    <path d="M3 1.5 5.5 4 3 6.5" />
                </svg>
            </span>
            <span class="information-object-name">{{ item.name }}</span>
            <span class="object-count">{{ item.children.length }}</span>
        </div>

        <div v-if="expanded && item.children.length" class="object-contents">
            <NodeInformationItem
                v-for="child in item.children"
                :key="child.key"
                :item="child"
                :problems-of="problemsOf"
                :drag-in="dragIn"
                nested
            />
        </div>
    </div>

    <div
        v-else
        class="information-field"
        :class="[severity, { nested, nodrag: dragIn, movable: dragIn }]"
        :title="problemsText"
        :draggable="!!dragIn"
        @dragstart.stop="onDragStart"
        @dragend="onDragEnd"
    >
        {{ item.name }}
    </div>
</template>

<style scoped>
.information-object {
    min-width: 0;
    margin-bottom: 2px;

    border: 1px solid #e0e7ff;
    border-radius: 3px;
    background: #f5f7ff;
}

.information-object.drop-target {
    border-style: dashed;
    border-color: #6366f1;
    background: #eef2ff;
}

.information-object-row {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    padding: 1.5px 2px;

    border-radius: 3px;
    cursor: pointer;
}

.information-object-row:hover {
    background: #e0e7ff;
}

.expand-icon {
    display: inline-flex;
    flex: 0 0 5px;
    width: 5px;
    height: 5px;

    transition: transform 0.15s ease;
}

.expand-icon.expanded {
    transform: rotate(90deg);
}

.expand-icon svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: #6366f1;
    stroke-width: 1.4;
}

.information-object-name {
    flex: 1;
    min-width: 0;

    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    color: #3730a3;
    font-weight: 700;
}

.object-count {
    flex: 0 0 auto;
    padding: 0 2px;
    border-radius: 999px;

    background: #e0e7ff;
    color: #4f46e5;
    font-size: var(--canvas-type-detail-meta);
    font-weight: 600;
}

.object-contents {
    padding: 0 2px 2px 6px;
}

.information-field {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    padding: 1.5px 2px;
    border-radius: 2px;
    line-height: 1.2;

    transition: background 0.1s ease;
}

.information-field.movable {
    cursor: grab;
}

.information-field:hover {
    background: #f1f5f9;
}

.information-field::before {
    content: '';
    display: inline-block;
    width: 2px;
    height: 2px;
    margin-right: 2px;
    border-radius: 50%;
    background: #94a3b8;
    vertical-align: middle;
}

.information-field.nested {
    padding-left: 3px;
    border-left: 1px solid #c7d2fe;
    border-radius: 0 2px 2px 0;
}

.information-field.nested::before {
    content: none;
}


/* Broken (red), e.g. inputs that come from another application without an api url that sends them */

.information-field.error {
    background: #fef2f2;
    color: #b91c1c;
}

.information-field.error::before {
    background: #ef4444;
}

.information-object.error {
    border-color: #fecaca;
    background: #fef2f2;
}

.information-object.error > .information-object-row .information-object-name {
    color: #b91c1c;
}

.information-object.error > .information-object-row .object-count {
    background: #fee2e2;
    color: #dc2626;
}


/* Worth a look (yellow), e.g. outputs that are not used by any other resource */

.information-field.warning {
    background: #fffbeb;
    color: #b45309;
}

.information-field.warning::before {
    background: #f59e0b;
}

.information-object.warning {
    border-color: #fcd34d;
    background: #fffbeb;
}

.information-object.warning > .information-object-row .information-object-name {
    color: #b45309;
}

.information-object.warning > .information-object-row .object-count {
    background: #fef3c7;
    color: #d97706;
}
</style>
