<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useViewStore } from '../../stores/canvas/view.store';
    import { useUIStore } from '../../stores/canvas/ui.store';
    import { FILE_TYPES, getChildTypes, getResourceIcon, getTypeLabel, type FileType, type ResourceType } from '../../types/resource.type';

    // The resources inside a resource: the scripts that run in an application, or the files of a file location
    // (a file location only stores files, a script is a file as well). In a file location they are called files
    const props = defineProps<{
        resourceId: string;
    }>();

    const resourceStore = useResourceStore();
    const viewStore = useViewStore();
    const UIStore = useUIStore();

    const isFileLocation = computed(() => resourceStore.getResource(props.resourceId)?.type === 'fileLocation');
    const noun = computed(() => isFileLocation.value ? 'file' : 'component');

    // What the type table allows inside it: scripts in an application, scripts and files in a file location
    const allowedTypes = computed<ResourceType[]>(() => {
        const parent = resourceStore.getResource(props.resourceId);
        return parent ? getChildTypes(parent.type) : [];
    });

    const components = computed(() =>
        resourceStore.getChildren(props.resourceId)
            .slice()
            .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))
    );

    const newName = ref('');
    const newType = ref<ResourceType>('script');
    const newFileType = ref<FileType>('excel');

    async function addComponent() {
        const name = newName.value.trim();
        if (!name) return;
        await resourceStore.createResource(newType.value, name, {
            parentId: props.resourceId,
            fileType: newType.value === 'file' ? newFileType.value : undefined
        });
        newName.value = '';
    }

    // Opens the details of the component by selecting its node on the canvas
    function openComponent(componentId: string) {
        const viewNode = viewStore.viewNodes.find(node => node.entityId === componentId);
        if (viewNode) UIStore.setSelectedEntity(viewNode.id, 'node');
    }
</script>

<template>
    <section v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>{{ isFileLocation ? 'Files' : 'Components' }}</span>
            <span class="detail-count">{{ components.length }}</span>
        </div>

        <div v-if="!components.length" class="detail-empty">
            {{ isFileLocation
                ? 'No files yet. Add the scripts and other files stored here.'
                : 'No scripts yet. Add the scripts that run in this application.' }}
        </div>

        <div
            v-for="component in components"
            :key="component.id"
            class="detail-row component-row"
            title="Open the details"
            @click="openComponent(component.id)"
        >
            <i :class="getResourceIcon(component)" class="detail-row-icon" :style="{ color: component.type === 'script' ? '#4f46e5' : '#ea580c' }" />
            <span class="detail-row-name">{{ component.name }}</span>
            <span class="detail-count">{{ getTypeLabel(component.type) }}</span>
            <button
                type="button"
                class="detail-delete-button"
                :title="`Delete ${noun}`"
                @click.stop="resourceStore.deleteResource(component.id)"
            >
                ×
            </button>
        </div>

        <div class="detail-add-row">
            <input
                v-model="newName"
                type="text"
                class="detail-input"
                :placeholder="`+ New ${getTypeLabel(newType).toLowerCase()}`"
                @keyup.enter="addComponent"
            />
            <select
                v-if="allowedTypes.length > 1"
                v-model="newType"
                class="detail-select kind-select"
                :title="`Kind of ${noun}`"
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
            <button
                type="button"
                class="detail-add-button"
                :title="`Add ${noun}`"
                :disabled="!newName.trim()"
                @click="addComponent"
            >
                <i class="pi pi-plus" />
            </button>
        </div>
    </section>
</template>

<style scoped>
.component-row {
    cursor: pointer;
}

.kind-select {
    flex: 0 0 auto;
    width: auto;
}
</style>
