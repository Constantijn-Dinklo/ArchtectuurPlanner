<script setup lang="ts">
    import { computed, ref, watch } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useViewStore } from '../../stores/canvas/view.store';
    import { useUIStore } from '../../stores/canvas/ui.store';
    import { ENDPOINT_TYPES, FILE_TYPES, RESOURCE_TYPES, getResourceIcon, getTypeLabel, type EndpointType, type FileType, type ResourceType } from '../../types/resource.type';

    // One resource section (resource container) of a resource: the scripts that run in an application, its endpoints,
    // the files of a file location, the tables of a database. Its label and the types it holds come from the type table
    const props = defineProps<{
        resourceId: string;
        section: string;
    }>();

    const resourceStore = useResourceStore();
    const viewStore = useViewStore();
    const UIStore = useUIStore();

    const rule = computed(() => {
        const parent = resourceStore.getResource(props.resourceId);
        return parent ? RESOURCE_TYPES[parent.type].resourceSections.find(section => section.name === props.section) : undefined;
    });

    const allowedTypes = computed(() => Object.keys(rule.value?.holds ?? {}) as ResourceType[]);

    // The children of the resource of the types this section holds
    const children = computed(() =>
        resourceStore.getChildren(props.resourceId)
            .filter(child => allowedTypes.value.includes(child.type))
            .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))
    );

    const newName = ref('');
    const newType = ref<ResourceType | undefined>(allowedTypes.value[0]);
    const newFileType = ref<FileType>('excel');
    const newEndpointType = ref<EndpointType>('dashboard');

    watch(allowedTypes, types => {
        if (!newType.value || !types.includes(newType.value)) newType.value = types[0];
    });

    async function addChild() {
        const name = newName.value.trim();
        if (!name || !newType.value) return;
        await resourceStore.createResource(newType.value, name, {
            parentId: props.resourceId,
            fileType: newType.value === 'file' ? newFileType.value : undefined,
            endpointType: newType.value === 'endpoint' ? newEndpointType.value : undefined
        });
        newName.value = '';
    }

    // Opens the details of the child by selecting its node on the canvas
    function openChild(childId: string) {
        const viewNode = viewStore.viewNodes.find(node => node.entityId === childId);
        if (viewNode) UIStore.setSelectedEntity(viewNode.id, 'node');
    }
</script>

<template>
    <section v-if="rule" v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ rule.label }}</span>
            <span class="detail-count">{{ children.length }}</span>
        </div>

        <div v-if="!children.length" class="detail-empty">{{ rule.empty }}</div>

        <div
            v-for="child in children"
            :key="child.id"
            class="detail-row child-row"
            title="Open the details"
            @click="openChild(child.id)"
        >
            <i :class="[getResourceIcon(child), child.type]" class="detail-row-icon" />
            <span class="detail-row-name">{{ child.name }}</span>
            <span v-if="allowedTypes.length > 1" class="detail-count">{{ getTypeLabel(child.type) }}</span>
            <button
                type="button"
                class="detail-delete-button"
                :title="`Delete ${getTypeLabel(child.type).toLowerCase()}`"
                @click.stop="resourceStore.deleteResource(child.id)"
            >
                ×
            </button>
        </div>

        <div v-if="newType" class="detail-add-row">
            <input
                v-model="newName"
                type="text"
                class="detail-input"
                :placeholder="`+ New ${getTypeLabel(newType).toLowerCase()}`"
                @keyup.enter="addChild"
            />
            <select
                v-if="allowedTypes.length > 1"
                v-model="newType"
                class="detail-select kind-select"
                title="Kind"
            >
                <option v-for="type in allowedTypes" :key="type" :value="type">{{ getTypeLabel(type) }}</option>
            </select>
            <select
                v-if="newType === 'file'"
                v-model="newFileType"
                class="detail-select kind-select"
                title="File type"
            >
                <option v-for="option in FILE_TYPES" :key="option.fileType" :value="option.fileType">
                    {{ option.label }}
                </option>
            </select>
            <select
                v-if="newType === 'endpoint'"
                v-model="newEndpointType"
                class="detail-select kind-select"
                title="Endpoint type"
            >
                <option v-for="option in ENDPOINT_TYPES" :key="option.endpointType" :value="option.endpointType">
                    {{ option.label }}
                </option>
            </select>
            <button
                type="button"
                class="detail-add-button"
                :title="`Add ${getTypeLabel(newType).toLowerCase()}`"
                :disabled="!newName.trim()"
                @click="addChild"
            >
                <i class="pi pi-plus" />
            </button>
        </div>
    </section>
</template>

<style scoped>
.child-row {
    cursor: pointer;
}

.detail-row-icon.script {
    color: #4f46e5;
}

.detail-row-icon.file {
    color: #ea580c;
}

.detail-row-icon.endpoint {
    color: #7c3aed;
}

.detail-row-icon.table {
    color: #6366f1;
}

.kind-select {
    flex: 0 0 auto;
    width: auto;
}
</style>
