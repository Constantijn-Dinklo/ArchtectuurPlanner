<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { getResourceIcon } from '../../types/resource.type';
    import InformationFlowsSection from './InformationFlowsSection.vue';
    import InputSection from './InputSection.vue';
    import OutputSection from './OutputSection.vue';

    // A script lives in an application or on a server: what it reads and writes, what it takes in and produces
    const props = defineProps<{
        scriptId: string;
    }>();

    const resourceStore = useResourceStore();

    const script = computed(() => resourceStore.getResource(props.scriptId));
    const host = computed(() => resourceStore.getParent(props.scriptId));

    function updateProperty(property: 'name' | 'description', value: string) {
        if (!script.value || (property === 'name' && !value.trim())) return;
        resourceStore.updateResource(script.value.id, { [property]: value });
    }

    // Deleting asks for a second click, so a script is not removed by accident
    const isConfirmingDelete = ref(false);
    let confirmTimeout: ReturnType<typeof setTimeout> | undefined;

    function onDeleteClick() {
        if (!script.value) return;
        if (!isConfirmingDelete.value) {
            isConfirmingDelete.value = true;
            confirmTimeout = setTimeout(() => { isConfirmingDelete.value = false; }, 3000);
            return;
        }
        clearTimeout(confirmTimeout);
        isConfirmingDelete.value = false;
        resourceStore.deleteResource(script.value.id);
    }
</script>

<template>
    <div v-if="script">
        <header class="detail-header">
            <span class="detail-header-icon script"><i :class="getResourceIcon(script)" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">Script · part of {{ host?.name ?? '?' }}</span>
                <h2>{{ script.name }}</h2>
            </div>
            <button
                type="button"
                class="delete-script-button"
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
                    :value="script.name"
                    type="text"
                    class="detail-input"
                    @change="updateProperty('name', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property description">
                <span class="detail-property-label">Description</span>
                <textarea
                    :value="script.description"
                    class="detail-input detail-textarea"
                    rows="2"
                    placeholder="What does the script do?"
                    @change="updateProperty('description', ($event.target as HTMLTextAreaElement).value)"
                />
            </label>
        </section>

        <!-- What it reads from and writes to -->
        <InformationFlowsSection :resource-id="script.id" direction="incoming" />
        <InformationFlowsSection :resource-id="script.id" direction="outgoing" />

        <!-- What it takes in and produces -->
        <InputSection :resource-id="script.id" />
        <OutputSection :resource-id="script.id" />
    </div>
</template>

<style scoped>
.detail-header-icon.script {
    background: #eef2ff;
    color: #4f46e5;
}

.delete-script-button {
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

.delete-script-button:hover {
    border-color: #fecaca;
    background: #fef2f2;
    color: #dc2626;
}

.delete-script-button.confirming {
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
