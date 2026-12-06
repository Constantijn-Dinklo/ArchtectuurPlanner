<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import ContainsSection from './ContainsSection.vue';
    import EndpointsSection from './EndpointsSection.vue';

    // A table is a component of its database, with its own details: its columns
    const props = defineProps<{
        tableId: string;
    }>();

    const resourceStore = useResourceStore();

    // Deleting asks for a second click, so a table is not removed by accident
    const isConfirmingDelete = ref(false);
    let confirmTimeout: ReturnType<typeof setTimeout> | undefined;

    function onDeleteClick(tableId: string) {
        if (!isConfirmingDelete.value) {
            isConfirmingDelete.value = true;
            confirmTimeout = setTimeout(() => { isConfirmingDelete.value = false; }, 3000);
            return;
        }
        clearTimeout(confirmTimeout);
        isConfirmingDelete.value = false;
        // Scripts that used the table stay connected to its database
        resourceStore.deleteResource(tableId);
    }

    const table = computed(() => resourceStore.getResource(props.tableId));
</script>

<template>
    <div v-if="table">
        <header class="detail-header">
            <span class="detail-header-icon table"><i class="pi pi-table" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">Table · part of {{ resourceStore.getResource(table.parentId)?.name ?? '?' }}</span>
                <h2>{{ table.name }}</h2>
            </div>

            <button
                type="button"
                class="delete-table-button"
                :class="{ confirming: isConfirmingDelete }"
                :title="isConfirmingDelete ? 'Click again to delete this table' : 'Delete table'"
                @click="onDeleteClick(table.id)"
            >
                <i class="pi pi-trash" />
                {{ isConfirmingDelete ? 'Click again to delete' : 'Delete' }}
            </button>
        </header>

        <!-- Its columns: what is written to it from other parts, and new columns -->
        <ContainsSection :resource-id="table.id" title="Columns" />

        <EndpointsSection
            :resource-id="table.id"
            resource-type="table"
        />
    </div>
</template>

<style scoped>
.delete-table-button {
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
    font-weight: 500;
    cursor: pointer;

    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.delete-table-button:hover {
    border-color: #fecaca;
    background: #fef2f2;
    color: #dc2626;
}

.delete-table-button.confirming {
    border-color: #dc2626;
    background: #dc2626;
    color: #ffffff;
}

.delete-table-button .pi {
    font-size: 11px;
}
</style>
