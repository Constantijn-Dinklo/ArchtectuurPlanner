<script setup lang="ts" generic="T">
    import { ref } from 'vue';
    import type { TreeItem } from '../../types/informationTree.types';

    // Information as a collapsible tree: a row per field or object, and in an opened object what is in it. Every place
    // that shows information uses it; what a row can do is given by the place, through the slots and removeTitle
    const props = withDefaults(defineProps<{
        items: TreeItem<T>[];
        empty?: string;
        // The title of the remove button of a row; no button when it returns nothing
        removeTitle?: (item: TreeItem<T>) => string | undefined;
        // Rows a level further in: used by the tree itself
        depth?: number;
    }>(), {
        empty: '',
        removeTitle: () => undefined,
        depth: 0
    });

    const emit = defineEmits<{
        remove: [item: TreeItem<T>];
    }>();

    defineSlots<{
        // After the name of a row, e.g. where it came from
        extra?: (props: { item: TreeItem<T> }) => unknown;
        // Before the remove button
        actions?: (props: { item: TreeItem<T> }) => unknown;
        // In an opened object, below what is in it, e.g. a way to add something to it
        inside?: (props: { item: TreeItem<T> }) => unknown;
    }>();

    // Objects start closed; the state is kept per key, so it stays when the tree changes
    const expanded = ref(new Set<string>());

    function toggle(item: TreeItem<T>) {
        if (item.kind !== 'object') return;
        const next = new Set(expanded.value);
        if (next.has(item.key)) next.delete(item.key);
        else next.add(item.key);
        expanded.value = next;
    }

    // Objects first, as everywhere
    function sorted(items: TreeItem<T>[]) {
        return [...items].sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'));
    }
</script>

<template>
    <div v-if="!items.length && empty" class="detail-empty">{{ empty }}</div>

    <template v-for="item in sorted(items)" :key="item.key">
        <div
            class="detail-row information-row"
            :class="[item.note?.tone, { expandable: item.kind === 'object', muted: item.muted }]"
            :title="item.note?.text"
            @click="toggle(item)"
        >
            <i
                v-if="item.kind === 'object'"
                class="pi pi-chevron-right expand-icon"
                :class="{ expanded: expanded.has(item.key) }"
            />
            <span v-if="item.kind === 'object'" class="object-icon">▱</span>
            <span v-else-if="item.marker" class="object-icon">{{ item.marker }}</span>

            <span class="detail-row-name">
                {{ item.label }}
                <span v-if="item.hint" class="entry-hint">{{ item.hint }}</span>
            </span>

            <slot name="extra" :item="item" />

            <span v-if="item.kind === 'object'" class="detail-count">{{ item.children.length }}</span>

            <slot name="actions" :item="item" />

            <button
                v-if="props.removeTitle(item)"
                type="button"
                class="detail-delete-button"
                :title="props.removeTitle(item)"
                @click.stop="emit('remove', item)"
            >
                ×
            </button>
        </div>

        <div v-if="item.kind === 'object' && expanded.has(item.key)" class="object-contents">
            <InformationTree
                :items="item.children"
                :remove-title="props.removeTitle"
                :depth="depth + 1"
                empty="Nothing in it here"
                @remove="child => emit('remove', child)"
            >
                <template #extra="slotProps"><slot name="extra" v-bind="slotProps" /></template>
                <template #actions="slotProps"><slot name="actions" v-bind="slotProps" /></template>
                <template #inside="slotProps"><slot name="inside" v-bind="slotProps" /></template>
            </InformationTree>
            <slot name="inside" :item="item" />
        </div>
    </template>
</template>

<style scoped>
.entry-hint {
    margin-left: 4px;

    color: #94a3b8;
    font-size: 11px;
}

.information-row.expandable {
    cursor: pointer;
}

/* Broken: red. Worth a look, e.g. not used or without a source: yellow. Only shown for context: grey italic */
.information-row.error .detail-row-name {
    color: #dc2626;
}

.information-row.warning .detail-row-name {
    color: #d97706;
}

.information-row.muted .detail-row-name {
    color: #94a3b8;
    font-style: italic;
}

.expand-icon {
    color: #94a3b8;
    font-size: 9px;
    transition: transform 0.15s ease;
}

.expand-icon.expanded {
    transform: rotate(90deg);
}

.object-icon {
    color: #94a3b8;
}

.object-contents {
    margin: 0 0 4px 12px;
    padding-left: 8px;
    border-left: 1px solid #e2e8f0;
}
</style>
