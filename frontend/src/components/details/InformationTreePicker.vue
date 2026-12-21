<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { Popover } from 'primevue';
    import type { PickNode, Picked } from '../../types/informationTree.types';

    // Picks information out of a tree, several at once. Each checkbox counts on its own:
    // - ticking an object ticks everything in it; unticking a part of it then leaves that part out of the object
    // - ticking a part of an object that is not ticked picks that part on its own
    // - what is already there is ticked and cannot be unticked, but what is new in it can be picked: it goes in there
    const props = withDefaults(defineProps<{
        nodes: PickNode[];
        placeholder?: string;
        emptyMessage?: string;
    }>(), {
        placeholder: '+ Add…',
        emptyMessage: 'Nothing to pick'
    });

    const emit = defineEmits<{
        add: [picked: Picked[]];
    }>();

    const popover = ref<InstanceType<typeof Popover>>();
    const search = ref('');
    const ticked = ref(new Set<string>());
    const expanded = ref(new Set<string>());

    function open(event: Event) {
        ticked.value = new Set();
        search.value = '';
        popover.value?.toggle(event);
    }

    const within = (node: PickNode): PickNode[] => node.children.flatMap(child => [child, ...within(child)]);
    const canTick = (node: PickNode) => !node.present && !node.unpickable;

    function toggle(node: PickNode) {
        if (!canTick(node)) return;
        const next = new Set(ticked.value);
        const on = !next.has(node.key);
        for (const each of [node, ...within(node)].filter(canTick)) {
            if (on) next.add(each.key);
            else next.delete(each.key);
        }
        ticked.value = next;
    }

    function isTicked(node: PickNode) {
        return !!node.present || ticked.value.has(node.key);
    }

    // What was picked, from the ticks: each ticked one whose object is not ticked is picked, with what in it is not ticked
    // left out. One that is in an object that is already there goes in there
    const picked = computed(() => {
        const result: Picked[] = [];
        const walk = (nodes: PickNode[], current: Picked | undefined, into: PickNode | undefined) => {
            for (const node of nodes) {
                if (node.present && !current) walk(node.children, undefined, node);
                else if (ticked.value.has(node.key) && !current) {
                    const pick: Picked = { node, into, leaveOut: [] };
                    result.push(pick);
                    walk(node.children, pick, undefined);
                }
                else if (current && (ticked.value.has(node.key) || node.present)) walk(node.children, current, undefined);
                else {
                    if (current && !node.unpickable) current.leaveOut.push(node);
                    walk(node.children, undefined, undefined);
                }
            }
        };
        walk(props.nodes, undefined, undefined);
        return result;
    });

    function add() {
        if (!picked.value.length) return;
        emit('add', picked.value);
        popover.value?.hide();
    }

    // <-- Searching: what matches, with the objects it is in -->
    function matches(node: PickNode, text: string): boolean {
        return node.label.toLowerCase().includes(text) || node.children.some(child => matches(child, text));
    }

    interface Row {
        node: PickNode;
        depth: number;
        open: boolean;
    }

    // The visible rows: opened objects show what is in them; while searching everything that matches is open
    const rows = computed(() => {
        const text = search.value.trim().toLowerCase();
        const result: Row[] = [];
        const add = (nodes: PickNode[], depth: number) => {
            for (const node of nodes) {
                if (text && !matches(node, text)) continue;
                const isOpen = !!text || expanded.value.has(node.key);
                result.push({ node, depth, open: isOpen });
                if (isOpen) add(node.children, depth + 1);
            }
        };
        add(props.nodes, 0);
        return result;
    });

    function toggleOpen(node: PickNode) {
        const next = new Set(expanded.value);
        if (next.has(node.key)) next.delete(node.key);
        else next.add(node.key);
        expanded.value = next;
    }
</script>

<template>
    <button type="button" class="tree-picker-trigger" :disabled="!nodes.length" :title="nodes.length ? undefined : emptyMessage" @click="open">
        <span>{{ nodes.length ? placeholder : emptyMessage }}</span>
        <i class="pi pi-chevron-down" />
    </button>

    <Popover ref="popover">
        <div class="tree-picker">
            <input v-model="search" type="text" class="detail-input tree-picker-search" placeholder="Search" />

            <div class="tree-picker-rows">
                <div v-if="!rows.length" class="detail-empty">Nothing found</div>
                <div
                    v-for="row in rows"
                    :key="row.node.key"
                    class="tree-picker-row"
                    :class="{ present: row.node.present, unpickable: row.node.unpickable }"
                    :style="{ paddingLeft: `${4 + row.depth * 16}px` }"
                >
                    <button
                        v-if="row.node.children.length"
                        type="button"
                        class="tree-picker-open"
                        :title="row.open ? 'Close' : 'Open'"
                        @click="toggleOpen(row.node)"
                    >
                        <i class="pi pi-chevron-right" :class="{ expanded: row.open }" />
                    </button>
                    <span v-else class="tree-picker-open" />

                    <label class="tree-picker-label">
                        <input
                            v-if="!row.node.unpickable"
                            type="checkbox"
                            :checked="isTicked(row.node)"
                            :disabled="!canTick(row.node)"
                            @change="toggle(row.node)"
                        />
                        <span v-if="row.node.kind === 'object'" class="object-icon">▱</span>
                        <span>{{ row.node.label }}</span>
                        <span v-if="row.node.hint" class="tree-picker-hint">{{ row.node.hint }}</span>
                        <span v-if="row.node.present" class="tree-picker-hint">already there</span>
                    </label>
                </div>
            </div>

            <div class="tree-picker-footer">
                <button type="button" class="tree-picker-add" :disabled="!picked.length" @click="add">
                    Add{{ picked.length ? ` ${picked.length}` : '' }}
                </button>
            </div>
        </div>
    </Popover>
</template>

<style scoped>
.tree-picker-trigger {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    height: 28px;
    margin-top: 4px;

    border: 1px dashed #cbd5e1;
    border-radius: 6px;
    background: #ffffff;

    color: #475569;
    font-size: 12px;
    cursor: pointer;
}

.tree-picker-trigger:hover:not(:disabled) {
    border-color: #6366f1;
    color: #4338ca;
}

.tree-picker-trigger:disabled {
    color: #94a3b8;
    cursor: default;
}

.tree-picker-trigger .pi {
    font-size: 9px;
}

.tree-picker {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 300px;
}

.tree-picker-search {
    height: 28px;
    font-size: 12px;
}

.tree-picker-rows {
    max-height: 320px;
    overflow-y: auto;
}

.tree-picker-row {
    display: flex;
    align-items: center;
    gap: 2px;
    min-height: 24px;
    font-size: 12px;
}

.tree-picker-row.present,
.tree-picker-row.unpickable {
    color: #94a3b8;
}

.tree-picker-open {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 16px;
    height: 16px;
    padding: 0;

    border: 0;
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
}

.tree-picker-open .pi {
    font-size: 9px;
    transition: transform 0.15s ease;
}

.tree-picker-open .pi.expanded {
    transform: rotate(90deg);
}

.tree-picker-label {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: 1;
    min-width: 0;
    cursor: pointer;
}

.tree-picker-hint {
    color: #94a3b8;
    font-size: 11px;
}

.object-icon {
    color: #94a3b8;
}

.tree-picker-footer {
    display: flex;
    justify-content: flex-end;
}

.tree-picker-add {
    height: 26px;
    padding: 0 12px;

    border: 0;
    border-radius: 6px;
    background: #6366f1;

    color: #ffffff;
    font-size: 12px;
    cursor: pointer;
}

.tree-picker-add:disabled {
    background: #c7d2fe;
    cursor: default;
}
</style>
