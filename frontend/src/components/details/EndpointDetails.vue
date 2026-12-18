<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { ENDPOINT_TYPES, getResourceIcon, type EndpointType } from '../../types/resource.type';
    import UsesSection from './UsesSection.vue';

    // An endpoint lives in an application: where people use its information, and what it uses of it
    const props = defineProps<{
        endpointId: string;
    }>();

    const resourceStore = useResourceStore();

    const endpoint = computed(() => resourceStore.getResource(props.endpointId));
    const host = computed(() => resourceStore.getParent(props.endpointId));

    function updateProperty(property: 'name' | 'description', value: string) {
        if (!endpoint.value || (property === 'name' && !value.trim())) return;
        resourceStore.updateResource(endpoint.value.id, { [property]: value });
    }

    // Deleting asks for a second click, so an endpoint is not removed by accident
    const isConfirmingDelete = ref(false);
    let confirmTimeout: ReturnType<typeof setTimeout> | undefined;

    function onDeleteClick() {
        if (!endpoint.value) return;
        if (!isConfirmingDelete.value) {
            isConfirmingDelete.value = true;
            confirmTimeout = setTimeout(() => { isConfirmingDelete.value = false; }, 3000);
            return;
        }
        clearTimeout(confirmTimeout);
        isConfirmingDelete.value = false;
        resourceStore.deleteResource(endpoint.value.id);
    }
</script>

<template>
    <div v-if="endpoint">
        <header class="detail-header">
            <span class="detail-header-icon endpoint"><i :class="getResourceIcon(endpoint)" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">Endpoint · part of {{ host?.name ?? '?' }}</span>
                <h2>{{ endpoint.name }}</h2>
            </div>
            <button
                type="button"
                class="delete-endpoint-button"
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
                    :value="endpoint.name"
                    type="text"
                    class="detail-input"
                    @change="updateProperty('name', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property">
                <span class="detail-property-label">Endpoint type</span>
                <select
                    :value="endpoint.endpointType"
                    class="detail-select"
                    @change="resourceStore.updateResource(endpoint.id, { endpointType: ($event.target as HTMLSelectElement).value as EndpointType })"
                >
                    <option v-for="option in ENDPOINT_TYPES" :key="option.endpointType" :value="option.endpointType">
                        {{ option.label }}
                    </option>
                </select>
            </label>

            <label class="detail-property description">
                <span class="detail-property-label">Description</span>
                <textarea
                    :value="endpoint.description"
                    class="detail-input detail-textarea"
                    rows="2"
                    placeholder="Who uses it, and for what?"
                    @change="updateProperty('description', ($event.target as HTMLTextAreaElement).value)"
                />
            </label>
        </section>

        <!-- What it uses of its application -->
        <UsesSection :resource-id="endpoint.id" />
    </div>
</template>

<style scoped>
.detail-header-icon.endpoint {
    background: #f5f3ff;
    color: #7c3aed;
}

.delete-endpoint-button {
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

.delete-endpoint-button:hover {
    border-color: #fecaca;
    background: #fef2f2;
    color: #dc2626;
}

.delete-endpoint-button.confirming {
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
