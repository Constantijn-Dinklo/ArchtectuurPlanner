<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useInformationFieldStore } from '../../stores/information/informationField.store';
    import { useInformationObjectStore } from '../../stores/information/informationObject.store';
    import { byLabel } from '../../services/connectionEndOptions.service';
    import { usePartService } from '../../services/part.service';
    import { useInformationRelationStore } from '../../stores/information/informationRelation.store';
    import { FILE_TYPES, RESOURCE_TYPES, getResourceIcon, getTypeLabel, type FileType, type Slot } from '../../types/resource.type';
    import type { InformationFieldToAdd, InformationObjectToAdd, InformationOption } from '../../types/connectionEnd.types';
    import InformationRelationsSection from './InformationRelationsSection.vue';
    import InformationEditor from './InformationEditor.vue';

    // The details of a component: a script (what it reads and writes, what it takes in and produces) or a file (what it contains)
    const props = defineProps<{
        componentId: string;
    }>();

    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const partService = usePartService();
    const informationRelationStore = useInformationRelationStore();

    const component = computed(() => resourceStore.getResource(props.componentId));
    const host = computed(() => resourceStore.getParent(props.componentId));

    // <-- What a script produces and a file contains: only what actually gets there, or new information -->

    // The fields and objects out of these lists, a field also when it is inside one of the objects
    function toOptions(fieldIds: string[], objectIds: string[]) {
        const fields = new Map<string, InformationOption>();
        const objects = new Map<string, InformationOption>();
        for (const objectId of objectIds) {
            const informationObject = informationObjectStore.getInformationObject(objectId);
            if (!informationObject) continue;
            objects.set(informationObject.id, { id: informationObject.id, label: informationObject.objectName });
            fieldIds = [...fieldIds, ...informationObject.informationFieldIds];
        }
        for (const fieldId of fieldIds) {
            const field = informationFieldStore.getInformationField(fieldId);
            if (field) fields.set(field.id, { id: field.id, label: field.fieldName });
        }
        return { fields: byLabel(fields), objects: byLabel(objects) };
    }

    // What can go into a slot from inside the resource itself, along its internal flows (the type table): a script
    // passes on what it takes in, from its input to its output, like an application
    function getFlowingIn(slot: Slot) {
        if (!component.value) return toOptions([], []);
        const fromSlots = RESOURCE_TYPES[component.value.type].internalFlows
            .filter(flow => flow.to === slot)
            .map(flow => resourceStore.getSlot(component.value, flow.from));
        return toOptions(fromSlots.flatMap(from => from.fieldIds), fromSlots.flatMap(from => from.objectIds));
    }

    const producible = computed(() => getFlowingIn('output'));

    // Information picked from what flows in gets a relation inside the resource, from the slot it flows from: so it is
    // known to be passed on, not made here. New information is only added
    function hasFlowInto(slot: Slot) {
        return !!component.value && RESOURCE_TYPES[component.value.type].internalFlows.some(flow => flow.to === slot);
    }

    function addInformation(slot: Slot, kind: 'field' | 'object', information: InformationFieldToAdd | InformationObjectToAdd) {
        if (!component.value) return;
        const isExisting = 'informationFieldId' in information || 'informationObjectId' in information;
        const passedOn = isExisting && hasFlowInto(slot)
            ? { ...information, sourceResourceId: component.value.id, sourceResourceType: component.value.type }
            : information;
        resourceStore.addInformation(component.value.id, slot, kind, passedOn);
    }


    interface InformationSection {
        slot: Slot;
        title: string;
        empty: string;
        fieldOptions: InformationOption[];
        objectOptions: InformationOption[];
        fieldOptionsEmpty: string;
        objectOptionsEmpty: string;
        // Whether new information can be made here (a script only takes in what exists where it reads from)
        allowNew: boolean;
    }

    // A section per slot of its type: a script has inputs and outputs like an application, a file contains information
    const slotSections = computed<Partial<Record<Slot, InformationSection>>>(() => ({
            input: {
                slot: 'input',
                title: 'Inputs',
                // Like an application: what it reads is chosen under Reads from, here only new information is made
                empty: 'Nothing taken in yet. Choose what the script reads under Reads from.',
                fieldOptions: [],
                objectOptions: [],
                fieldOptionsEmpty: '',
                objectOptionsEmpty: '',
                allowNew: true
            },
            output: {
                slot: 'output',
                title: 'Outputs',
                empty: 'Nothing produced yet. Add what the script delivers, then choose where it goes under Writes to.',
                fieldOptions: producible.value.fields,
                objectOptions: producible.value.objects,
                fieldOptionsEmpty: 'The script takes in no fields yet',
                objectOptionsEmpty: 'The script takes in no objects yet',
                allowNew: true
            },
            contains: {
                slot: 'contains',
                title: 'Contains',
                // Like a table: what is written to it is added here, here only new information is made
                empty: 'Nothing yet. Write to it from an application or script, or add new information stored in it.',
                fieldOptions: [],
                objectOptions: [],
                fieldOptionsEmpty: '',
                objectOptionsEmpty: '',
                allowNew: true
            }
        }));

    const informationSections = computed(() => component.value
        ? RESOURCE_TYPES[component.value.type].slots
            .map(slot => slotSections.value[slot])
            .filter(section => section !== undefined)
        : []
    );

    function getSlotCount(slot: Slot) {
        const information = resourceStore.getSlot(component.value, slot);
        return information.fieldIds.length + information.objectIds.length;
    }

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
        <section
            v-for="section in informationSections"
            :key="section.slot"
            v-collapsible
            class="detail-section"
        >
            <div class="detail-section-title">
                <span>{{ section.title }}</span>
                <span class="detail-count">{{ getSlotCount(section.slot) }}</span>
            </div>

            <!-- Existing information can only be picked where it flows in from inside the resource itself (a
                 script's output, from its input). Everything else arrives through Reads from or Writes to; here
                 only new information is made -->
            <InformationEditor
                :information-field-ids="resourceStore.getSlot(component, section.slot).fieldIds"
                :information-object-ids="resourceStore.getSlot(component, section.slot).objectIds"
                :field-options="section.fieldOptions"
                :object-options="section.objectOptions"
                :empty-text="section.empty"
                :field-options-empty="section.fieldOptionsEmpty"
                :object-options-empty="section.objectOptionsEmpty"
                :allow-new="section.allowNew"
                :allow-existing="hasFlowInto(section.slot)"
                @add-field="information => addInformation(section.slot, 'field', information)"
                @remove-field="id => resourceStore.removeInformation(component!.id, section.slot, 'field', id)"
                @add-object="information => addInformation(section.slot, 'object', information)"
                @remove-object="id => resourceStore.removeInformation(component!.id, section.slot, 'object', id)"
            />
        </section>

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
