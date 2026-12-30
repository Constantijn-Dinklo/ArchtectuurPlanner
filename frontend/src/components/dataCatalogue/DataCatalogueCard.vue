<script setup lang="ts">
    import { computed, ref, watch } from 'vue';
    import { Select } from 'primevue';
    import { useDataCatalogueService, type SourceOptionGroup } from '../../services/dataCatalogue.service';
    import { useInformationChainService, type InformationKind } from '../../services/informationChain.service';
    import { getSeverity } from '../../services/informationProblems.service';
    import { useInformationObjectService, type ObjectChildToAdd } from '../../services/informationObject.service';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import { useInformationPickingService } from '../../services/informationPicking.service';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import type { Picked, TreeItem } from '../../types/informationTree.types';
    import type { Kind } from '../../types/resource.type';
    import { SOURCE_METHODS, type SourceMethod } from '../../types/informationField.type';
    import InformationEditor from '../details/InformationEditor.vue';
    import InformationChainView from '../InformationChainView.vue';

    // One piece of information. The row shows whether it has a source; setting it, its chains
    // and what uses it are only available when the card is opened
    const props = defineProps<{
        kind: InformationKind;
        informationId: string;
        name: string;
        sourceOptions: SourceOptionGroup[];
    }>();

    const dataCatalogueService = useDataCatalogueService();
    const informationChainService = useInformationChainService();
    const informationObjectService = useInformationObjectService();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const pickingService = useInformationPickingService();
    const resourceStore = useResourceStore();

    const expanded = ref(false);
    const chain = computed(() => informationChainService.getChain(props.kind, props.informationId));

    const information = computed(() => props.kind === 'field'
        ? informationFieldStore.getInformationField(props.informationId)
        : informationObjectStore.getInformationObject(props.informationId));

    // The objects it is part of: as long as it is, it cannot be deleted
    const containingObjectNames = computed(() => informationObjectStore.getContainingObjects(props.informationId)
        .map(object => object.objectName)
        .sort((a, b) => a.localeCompare(b)));

    // The definition of an object: everything it has been given anywhere, as a tree. Only what is directly in it can be
    // taken out here; what is further down belongs to the definition of the object it is in
    const children = computed(() => props.kind === 'object' ? informationObjectStore.getInformationObject(props.informationId)?.children ?? [] : []);

    function toItem(kind: Kind, id: string, key: string, direct: boolean): TreeItem<{ id: string, direct: boolean }> {
        const object = kind === 'object' ? informationObjectStore.getInformationObject(id) : undefined;
        return {
            key,
            kind,
            label: resourceStore.getInformationName(kind, id),
            children: (object?.children ?? []).map(child => toItem(child.kind, child.id, `${key}/${child.id}`, false)),
            data: { id, direct }
        };
    }

    const items = computed(() => children.value.map(child => toItem(child.kind, child.id, child.id, true)));

    // What an object can get: every field, and every object that does not have this one in it
    const nodes = computed(() => pickingService.fromDefinitions({
        flat: true,
        isPresent: ([own]) => children.value.some(child => child.id === own?.informationId),
        excludeObject: id => informationObjectStore.getContents([id]).objectIds.has(props.informationId)
    }));

    // Returns whether it was saved
    async function addChild(child: ObjectChildToAdd) {
        cardError.value = '';
        try {
            await informationObjectService.addChild(props.informationId, child);
            return true;
        }
        catch (error: any) {
            cardError.value = error.response?.data?.error ?? `Could not add this (${error.message})`;
            return false;
        }
    }

    // One by one: it stops at the first that is refused. Returns whether all of them were saved (SendPicked)
    async function addPicked(picked: Picked[]) {
        for (const { node } of picked) {
            if (!await addChild({ kind: node.kind, id: node.informationId })) return false;
        }
        return true;
    }

    // Only takes it out of the definition, when no place has it in this object; the field or object itself stays
    async function removeChild(childId: string) {
        cardError.value = '';
        try {
            await informationObjectService.removeChild(props.informationId, childId);
        }
        catch (error: any) {
            cardError.value = error.response?.data?.error ?? `Could not remove this (${error.message})`;
        }
    }

    // What still uses the information; undefined until it is known. It can only be deleted when nothing does
    const usage = ref<string[]>();
    const cardError = ref('');

    // Choosing a source also adds the information to that place
    async function setSource(optionId: string | null) {
        const option = props.sourceOptions.flatMap(group => group.items).find(item => item.id === optionId);
        cardError.value = '';
        try {
            await dataCatalogueService.setSource(props.kind, props.informationId, option?.target ?? null);
        }
        catch (error: any) {
            cardError.value = error.response?.data?.error ?? `Could not save the source (${error.message})`;
        }
    }

    async function setSourceMethod(sourceMethod: SourceMethod | null) {
        cardError.value = '';
        try {
            if (props.kind === 'field') await informationFieldStore.setSourceMethod(props.informationId, sourceMethod);
            else await informationObjectStore.setSourceMethod(props.informationId, sourceMethod);
        }
        catch (error: any) {
            cardError.value = error.response?.data?.error ?? `Could not save the method (${error.message})`;
        }
    }

    async function toggle() {
        expanded.value = !expanded.value;
        if (expanded.value) await fetchUsage();
    }

    // What goes in or out of an object can change whether it can be deleted while the card is open
    watch(containingObjectNames, () => {
        if (expanded.value) fetchUsage();
    });

    async function fetchUsage() {
        usage.value = undefined;
        cardError.value = '';
        try {
            usage.value = props.kind === 'field'
                ? await informationFieldStore.fetchUsage(props.informationId)
                : await informationObjectStore.fetchUsage(props.informationId);
        }
        catch (error: any) {
            cardError.value = error.response?.data?.error ?? `Could not check what uses this (${error.message})`;
        }
    }

    // Deleting asks for a second click, so information is not removed by accident
    const isConfirmingDelete = ref(false);
    let confirmTimeout: ReturnType<typeof setTimeout> | undefined;

    async function onDeleteClick() {
        if (!isConfirmingDelete.value) {
            isConfirmingDelete.value = true;
            confirmTimeout = setTimeout(() => { isConfirmingDelete.value = false; }, 3000);
            return;
        }
        clearTimeout(confirmTimeout);
        isConfirmingDelete.value = false;

        try {
            if (props.kind === 'field') await informationFieldStore.deleteInformationField(props.informationId);
            else await informationObjectStore.deleteInformationObject(props.informationId);
        }
        catch (error: any) {
            cardError.value = error.response?.data?.error ?? `Could not delete this (${error.message})`;
        }
    }
</script>

<template>
    <article class="data-catalogue-card" :class="{ expanded }">
        <div class="card-header">
            <button type="button" class="card-toggle" :aria-expanded="expanded" @click="toggle">
                <i class="pi pi-chevron-right card-chevron" />
                <span class="card-icon" :class="kind" aria-hidden="true">{{ kind === 'object' ? '▱' : '' }}</span>
                <span class="card-name">{{ name }}</span>
                <span
                    v-for="objectName in containingObjectNames"
                    :key="objectName"
                    class="card-object"
                    :title="`Part of the information object ${objectName}`"
                >
                    ▱ {{ objectName }}
                </span>
            </button>

            <i
                v-if="information && !information.source"
                class="pi pi-exclamation-triangle no-source-icon"
                :class="getSeverity('noSource')"
                title="No source chosen"
            />
        </div>

        <div v-if="expanded && chain" class="card-content">
            <div class="card-properties">
                <div class="card-property">
                    <span class="property-label">Source</span>
                    <Select
                        :model-value="information?.source?.resourceId ?? null"
                        :options="sourceOptions"
                        option-group-label="label"
                        option-group-children="items"
                        option-label="name"
                        option-value="id"
                        placeholder="Add source"
                        filter
                        show-clear
                        size="small"
                        class="detail-prime-select property-select source-select"
                        aria-label="Source"
                        @update:model-value="setSource"
                    />
                </div>
                <div class="card-property">
                    <span class="property-label">Method</span>
                    <Select
                        :model-value="information?.sourceMethod ?? null"
                        :options="SOURCE_METHODS"
                        option-label="label"
                        option-value="method"
                        placeholder="Add method"
                        show-clear
                        size="small"
                        class="detail-prime-select property-select method-select"
                        aria-label="Source method"
                        @update:model-value="setSourceMethod"
                    />
                </div>
            </div>

            <template v-if="kind === 'object'">
                <h3 class="content-title">
                    Contains
                    <span class="content-count">{{ children.length }}</span>
                </h3>
                <div class="object-fields">
                    <InformationEditor
                        :items="items"
                        :nodes="nodes"
                        empty-text="Nothing in it yet"
                        pick-placeholder="+ Add existing information…"
                        allow-new
                        :remove-title="item => item.data.direct ? 'Take it out of this object' : undefined"
                        :send="addPicked"
                        @remove="item => removeChild(item.data.id)"
                        @add-new="(kind, name) => addChild({ kind, name })"
                    />
                </div>
            </template>

            <h3 class="content-title">Information chain</h3>
            <InformationChainView :chain="chain" />

            <!-- Only offered when nothing uses the information -->
            <button
                v-if="usage && !usage.length"
                type="button"
                class="delete-button"
                :class="{ confirming: isConfirmingDelete }"
                @click="onDeleteClick"
            >
                <i class="pi pi-trash" />
                {{ isConfirmingDelete ? 'Click again to delete' : 'Delete' }}
            </button>
        </div>

        <div v-if="cardError" class="card-error">{{ cardError }}</div>
    </article>
</template>

<style scoped>
.data-catalogue-card {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    background: #ffffff;
}

.card-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 8px;
    border-radius: 8px;
}

.card-header:hover {
    background: #f8fafc;
}

.card-toggle {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 8px;

    min-width: 0;
    min-height: 40px;
    padding: 0 0 0 12px;

    border: 0;
    background: transparent;

    color: #1e293b;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.no-source-icon {
    font-size: 12px;
}

.no-source-icon.error {
    color: #dc2626;
}

.no-source-icon.warning {
    color: #d97706;
}

.card-chevron {
    color: #94a3b8;
    font-size: 9px;
    transition: transform 0.15s ease;
}

.expanded .card-chevron {
    transform: rotate(90deg);
}

.card-icon {
    display: inline-flex;
    flex: 0 0 12px;
    align-items: center;
    justify-content: center;
    color: #4f46e5;
}

/* The same dot as the fields in the inputs and outputs of a node */
.card-icon.field::before {
    content: '';
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #94a3b8;
}

.card-name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;

    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
}

/* The object a field is part of */
.card-object {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    padding: 0 7px;

    border: 1px dashed #a5b4fc;
    border-radius: 999px;
    background: #eef2ff;

    color: #4338ca;
    font-size: 11px;
    line-height: 18px;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.card-content {
    padding: 4px 12px 10px 22px;
    border-top: 1px solid #f1f5f9;
    color: var(--p-text-color);
    text-align: left;
}

.card-properties {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 6px;
}

.card-property {
    display: flex;
    align-items: center;
    gap: 8px;
}

.property-label {
    flex: 0 0 44px;
    color: #64748b;
    font-size: 11px;
}

.property-select.p-select {
    height: 22px;
    margin-top: 0;
}

.source-select.p-select {
    width: 220px;
}

.method-select.p-select {
    width: 130px;
}

.property-select.p-select :deep(.p-select-label) {
    padding: 0 6px;
    color: #1e293b;
    font-size: 11px;
    line-height: 20px;
}

.property-select.p-select :deep(.p-select-label.p-placeholder) {
    color: #94a3b8;
}

.property-select.p-select :deep(.p-select-dropdown) {
    width: 20px;
}

.property-select :deep(.p-select-clear-icon) {
    width: 9px;
    height: 9px;
}

/* The controls to add a field stay small next to each other, below the fields themselves */
.object-fields {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
}

.object-fields :deep(.detail-empty),
.object-fields :deep(.information-chips) {
    flex: 0 0 100%;
}

.object-fields :deep(.information-pickers) {
    flex: 0 0 110px;
}

.object-fields :deep(.detail-prime-select.p-select) {
    height: 22px;
    margin-top: 0;
}

.object-fields :deep(.detail-prime-select .p-select-label) {
    padding: 0 6px;
    font-size: 11px;
    line-height: 20px;
}

.object-fields :deep(.detail-prime-select .p-select-dropdown) {
    width: 20px;
}

.object-fields :deep(.detail-add-row) {
    flex: 0 0 170px;
    margin-top: 0;
}

.object-fields :deep(.detail-input) {
    height: 22px;
    padding: 0 6px;
    font-size: 11px;
}

.object-fields :deep(.detail-add-button) {
    width: 22px;
    height: 22px;
    font-size: 9px;
}

.object-fields :deep(.detail-add-button .pi) {
    font-size: 9px;
}

.content-title {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 0 4px;

    color: #475569;
    font-size: 11px;
    font-weight: 600;
}

.content-count {
    padding: 0 6px;
    border-radius: 999px;

    background: #e2e8f0;
    color: #64748b;
    font-size: 10px;
    line-height: 16px;
}

.delete-button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    margin-top: 8px;
    padding: 0 9px;

    border: 1px solid #e2e8f0;
    border-radius: 6px;
    background: #ffffff;

    color: #64748b;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
}

.delete-button:hover {
    border-color: #fecaca;
    background: #fef2f2;
    color: #dc2626;
}

.delete-button.confirming {
    border-color: #dc2626;
    background: #dc2626;
    color: #ffffff;
}

.card-error {
    padding: 0 12px 8px 22px;
    color: #b91c1c;
    font-size: 11px;
}
</style>
