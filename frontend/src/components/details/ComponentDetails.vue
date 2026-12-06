<script setup lang="ts">
    import { computed, ref, type Component } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { usePartService } from '../../services/part.service';
    import { useInformationRelationStore } from '../../stores/information/informationRelation.store';
    import { FILE_TYPES, RESOURCE_TYPES, getResourceIcon, getTypeLabel, type FileType, type Slot } from '../../types/resource.type';
    import InformationRelationsSection from './InformationRelationsSection.vue';
    import InputSection from './InputSection.vue';
    import OutputSection from './OutputSection.vue';
    import ContainsSection from './ContainsSection.vue';

    // The details of a component: a script (what it reads and writes, what it takes in and produces) or a file (what it contains)
    const props = defineProps<{
        componentId: string;
    }>();

    const resourceStore = useResourceStore();
    const partService = usePartService();
    const informationRelationStore = useInformationRelationStore();

    const component = computed(() => resourceStore.getResource(props.componentId));
    const host = computed(() => resourceStore.getParent(props.componentId));

    // The section of each slot: a script has an input and output like an application, a file contains information
    const SLOT_SECTIONS: Partial<Record<Slot, Component>> = {
        input: InputSection,
        output: OutputSection,
        contains: ContainsSection
    };

    const slotSections = computed(() => component.value
        ? RESOURCE_TYPES[component.value.type].slots
            .map(slot => ({ slot, section: SLOT_SECTIONS[slot] }))
            .filter(entry => entry.section !== undefined)
        : []
    );

    // The parts that write to this file and that read from it: the other ends of its relations
    function getOtherEnds(side: 'writers' | 'readers') {
        const ids = new Set(side === 'writers'
            ? informationRelationStore.getRelationsInto(props.componentId).map(relation => relation.sourceResourceId)
            : informationRelationStore.getRelationsOutOf(props.componentId).map(relation => relation.targetResourceId));
        ids.delete(props.componentId);
        return [...ids]
            .map(id => ({ id, label: partService.getPartLabel(id), icon: partService.getPart(id)?.icon ?? 'pi pi-box' }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    const fileUsers = computed(() => [
        { key: 'writers', title: 'Written by', empty: 'Nothing writes to this file yet', parts: getOtherEnds('writers') },
        { key: 'readers', title: 'Read by', empty: 'Nothing reads from this file yet', parts: getOtherEnds('readers') }
    ]);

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

            <label class="detail-property description">
                <span class="detail-property-label">Description</span>
                <textarea
                    :value="component.description"
                    class="detail-input detail-textarea"
                    rows="2"
                    :placeholder="component.type === 'script' ? 'What does the script do?' : 'What is the file used for?'"
                    @change="updateProperty('description', ($event.target as HTMLTextAreaElement).value)"
                />
            </label>
        </section>

        <!-- Script: what it reads from and writes to -->
        <template v-if="component.type === 'script'">
            <InformationRelationsSection :resource-id="component.id" direction="incoming" />
            <InformationRelationsSection :resource-id="component.id" direction="outgoing" />
        </template>

        <!-- The information the script takes in and produces, or the file contains -->
        <component
            :is="entry.section"
            v-for="entry in slotSections"
            :key="entry.slot"
            :resource-id="component.id"
        />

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
