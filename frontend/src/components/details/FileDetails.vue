<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { usePartService } from '../../services/part.service';
    import { useInformationFlowStore } from '../../stores/information/informationFlow.store';
    import { FILE_TYPES, getResourceIcon, type FileType } from '../../types/resource.type';
    import ContainsSection from './ContainsSection.vue';

    // A file lives in a file location: what it contains, and what writes to it and reads from it
    const props = defineProps<{
        fileId: string;
    }>();

    const resourceStore = useResourceStore();
    const partService = usePartService();
    const informationFlowStore = useInformationFlowStore();

    const file = computed(() => resourceStore.getResource(props.fileId));
    const host = computed(() => resourceStore.getParent(props.fileId));

    // The parts that write to this file and that read from it: the other ends of its flows
    function getOtherEnds(side: 'writers' | 'readers') {
        const ids = new Set(side === 'writers'
            ? informationFlowStore.getFlowsInto(props.fileId).map(flow => flow.source.resourceId)
            : informationFlowStore.getFlowsOutOf(props.fileId).map(flow => flow.target.resourceId));
        ids.delete(props.fileId);
        return [...ids]
            .map(id => ({ id, label: partService.getPartLabel(id), icon: partService.getPart(id)?.icon ?? 'pi pi-box' }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    const fileUsers = computed(() => [
        { key: 'writers', title: 'Written by', empty: 'Nothing writes to this file yet', parts: getOtherEnds('writers') },
        { key: 'readers', title: 'Read by', empty: 'Nothing reads from this file yet', parts: getOtherEnds('readers') }
    ]);

    function updateProperty(property: 'name' | 'description', value: string) {
        if (!file.value || (property === 'name' && !value.trim())) return;
        resourceStore.updateResource(file.value.id, { [property]: value });
    }

    // Deleting asks for a second click, so a file is not removed by accident
    const isConfirmingDelete = ref(false);
    let confirmTimeout: ReturnType<typeof setTimeout> | undefined;

    function onDeleteClick() {
        if (!file.value) return;
        if (!isConfirmingDelete.value) {
            isConfirmingDelete.value = true;
            confirmTimeout = setTimeout(() => { isConfirmingDelete.value = false; }, 3000);
            return;
        }
        clearTimeout(confirmTimeout);
        isConfirmingDelete.value = false;
        resourceStore.deleteResource(file.value.id);
    }
</script>

<template>
    <div v-if="file">
        <header class="detail-header">
            <span class="detail-header-icon file"><i :class="getResourceIcon(file)" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">File · part of {{ host?.name ?? '?' }}</span>
                <h2>{{ file.name }}</h2>
            </div>
            <button
                type="button"
                class="delete-file-button"
                :class="{ confirming: isConfirmingDelete }"
                @click="onDeleteClick"
            >
                <i class="pi pi-trash" />
                {{ isConfirmingDelete ? 'Click again to delete' : 'Delete' }}
            </button>
        </header>

        <section v-collapsible class="detail-section">
            <div class="detail-section-title">Properties</div>

            <label class="detail-property">
                <span class="detail-property-label">Name</span>
                <input
                    :value="file.name"
                    type="text"
                    class="detail-input"
                    @change="updateProperty('name', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property">
                <span class="detail-property-label">File type</span>
                <select
                    :value="file.fileType"
                    class="detail-select"
                    @change="resourceStore.updateResource(file.id, { fileType: ($event.target as HTMLSelectElement).value as FileType })"
                >
                    <option v-for="option in FILE_TYPES" :key="option.fileType" :value="option.fileType">
                        {{ option.label }}
                    </option>
                </select>
            </label>

            <label class="detail-property description">
                <span class="detail-property-label">Description</span>
                <textarea
                    :value="file.description"
                    class="detail-input detail-textarea"
                    rows="2"
                    placeholder="What is the file used for?"
                    @change="updateProperty('description', ($event.target as HTMLTextAreaElement).value)"
                />
            </label>
        </section>

        <!-- What it contains -->
        <ContainsSection :resource-id="file.id" />

        <!-- What writes to it and reads from it, changed under Sends to / Receives from of those parts -->
        <section v-for="users in fileUsers" :key="users.key" v-collapsible class="detail-section">
            <div class="detail-section-title">
                <span>{{ users.title }}</span>
                <span class="detail-count">{{ users.parts.length }}</span>
            </div>
            <div v-if="!users.parts.length" class="detail-empty">{{ users.empty }}</div>
            <div v-for="part in users.parts" :key="part.id" class="detail-row">
                <i :class="part.icon" class="detail-row-icon" />
                <span class="detail-row-name">{{ part.label }}</span>
            </div>
        </section>
    </div>
</template>

<style scoped>
.detail-header-icon.file {
    background: #fff7ed;
    color: #ea580c;
}

.delete-file-button {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 9px;

    border: 1px solid #e2e8f0;
    border-radius: 6px;
    background: #ffffff;

    color: #64748b;
    font-size: 11px;
    cursor: pointer;
}

.delete-file-button:hover {
    border-color: #fecaca;
    background: #fef2f2;
    color: #dc2626;
}

.delete-file-button.confirming {
    border-color: #dc2626;
    background: #dc2626;
    color: #ffffff;
}

.detail-property.description {
    align-items: flex-start;
    padding-top: 4px;
}

.detail-property.description .detail-property-label {
    padding-top: 6px;
}

.detail-textarea {
    height: auto;
    min-height: 44px;
    padding: 6px 8px;
    resize: vertical;
}
</style>
