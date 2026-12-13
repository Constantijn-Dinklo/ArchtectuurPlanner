<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { usePartService } from '../../services/part.service';
    import { useInformationFlowStore } from '../../stores/information/informationFlow.store';
    import { ENDPOINT_TYPES, FILE_TYPES, getResourceIcon, getTypeLabel, type EndpointType, type FileType } from '../../types/resource.type';
    import InformationFlowsSection from './InformationFlowsSection.vue';
    import InputSection from './InputSection.vue';
    import OutputSection from './OutputSection.vue';
    import ContainsSection from './ContainsSection.vue';
    import UsesSection from './UsesSection.vue';

    // The details of a component: a script (what it reads and writes, what it takes in and produces), a file (what it
    // contains) or an endpoint (what it uses of its application)
    const props = defineProps<{
        componentId: string;
    }>();

    const resourceStore = useResourceStore();
    const partService = usePartService();
    const informationFlowStore = useInformationFlowStore();

    const component = computed(() => resourceStore.getResource(props.componentId));
    const host = computed(() => resourceStore.getParent(props.componentId));

    // The parts that write to this file and that read from it: the other ends of its flows
    function getOtherEnds(side: 'writers' | 'readers') {
        const ids = new Set(side === 'writers'
            ? informationFlowStore.getFlowsInto(props.componentId).map(flow => flow.source.resourceId)
            : informationFlowStore.getFlowsOutOf(props.componentId).map(flow => flow.target.resourceId));
        ids.delete(props.componentId);
        return [...ids]
            .map(id => ({ id, label: partService.getPartLabel(id), icon: partService.getPart(id)?.icon ?? 'pi pi-box' }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    const fileUsers = computed(() => [
        { key: 'writers', title: 'Written by', empty: 'Nothing writes to this file yet', parts: getOtherEnds('writers') },
        { key: 'readers', title: 'Read by', empty: 'Nothing reads from this file yet', parts: getOtherEnds('readers') }
    ]);

    // What the description asks for, per type of component
    const DESCRIPTION_PLACEHOLDERS: Partial<Record<string, string>> = {
        script: 'What does the script do?',
        file: 'What is the file used for?',
        endpoint: 'Who uses it, and for what?'
    };

    function updateProperty(property: 'name' | 'description', value: string) {
        if (!component.value || (property === 'name' && !value.trim())) return;
        resourceStore.updateResource(component.value.id, { [property]: value });
    }

    // Deleting asks for a second click, so a component is not removed by accident
    const isConfirmingDelete = ref(false);
    let confirmTimeout: ReturnType<typeof setTimeout> | undefined;

    function onDeleteClick() {
        if (!component.value) return;
        if (!isConfirmingDelete.value) {
            isConfirmingDelete.value = true;
            confirmTimeout = setTimeout(() => { isConfirmingDelete.value = false; }, 3000);
            return;
        }
        clearTimeout(confirmTimeout);
        isConfirmingDelete.value = false;
        resourceStore.deleteResource(component.value.id);
    }
</script>

<template>
    <div v-if="component">
        <header class="detail-header">
            <span class="detail-header-icon" :class="component.type">
                <i :class="getResourceIcon(component)" />
            </span>
            <div class="detail-header-text">
                <span class="detail-type-label">{{ getTypeLabel(component.type) }} · part of {{ host?.name ?? '?' }}</span>
                <h2>{{ component.name }}</h2>
            </div>
            <button
                type="button"
                class="delete-component-button"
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
                    :value="component.name"
                    type="text"
                    class="detail-input"
                    @change="updateProperty('name', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label v-if="component.type === 'file'" class="detail-property">
                <span class="detail-property-label">File type</span>
                <select
                    :value="component.fileType"
                    class="detail-select"
                    @change="resourceStore.updateResource(component.id, { fileType: ($event.target as HTMLSelectElement).value as FileType })"
                >
                    <option v-for="option in FILE_TYPES" :key="option.fileType" :value="option.fileType">
                        {{ option.label }}
                    </option>
                </select>
            </label>

            <label v-if="component.type === 'endpoint'" class="detail-property">
                <span class="detail-property-label">Endpoint type</span>
                <select
                    :value="component.endpointType"
                    class="detail-select"
                    @change="resourceStore.updateResource(component.id, { endpointType: ($event.target as HTMLSelectElement).value as EndpointType })"
                >
                    <option v-for="option in ENDPOINT_TYPES" :key="option.endpointType" :value="option.endpointType">
                        {{ option.label }}
                    </option>
                </select>
            </label>

            <label class="detail-property description">
                <span class="detail-property-label">Description</span>
                <textarea
                    :value="component.description"
                    class="detail-input detail-textarea"
                    rows="2"
                    :placeholder="DESCRIPTION_PLACEHOLDERS[component.type] ?? 'What is it used for?'"
                    @change="updateProperty('description', ($event.target as HTMLTextAreaElement).value)"
                />
            </label>
        </section>

        <!-- Script: what it reads from and writes to -->
        <template v-if="component.type === 'script'">
            <InformationFlowsSection :resource-id="component.id" direction="incoming" />
            <InformationFlowsSection :resource-id="component.id" direction="outgoing" />
        </template>

        <!-- Script: what it takes in and produces -->
        <template v-if="component.type === 'script'">
            <InputSection :resource-id="component.id" />
            <OutputSection :resource-id="component.id" />
        </template>

        <!-- Endpoint: what it uses of its application -->
        <UsesSection v-if="component.type === 'endpoint'" :resource-id="component.id" />

        <!-- File: what it contains -->
        <ContainsSection v-if="component.type === 'file'" :resource-id="component.id" />

        <!-- File: what writes to it and reads from it, changed under Sends to / Receives from of those parts -->
        <template v-if="component.type === 'file'">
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
        </template>
    </div>
</template>

<style scoped>
.detail-header-icon.script {
    background: #eef2ff;
    color: #4f46e5;
}

.detail-header-icon.file {
    background: #fff7ed;
    color: #ea580c;
}

.detail-header-icon.endpoint {
    background: #f5f3ff;
    color: #7c3aed;
}

.delete-component-button {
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

.delete-component-button:hover {
    border-color: #fecaca;
    background: #fef2f2;
    color: #dc2626;
}

.delete-component-button.confirming {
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
