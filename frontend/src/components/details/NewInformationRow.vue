<script setup lang="ts">
    import { ref } from 'vue';
    import type { InformationFieldToAdd, InformationObjectToAdd } from '../../types/connectionEnd.types';

    // Inputs to make a new field or object, for the sections where information is made
    withDefaults(defineProps<{
        // Only fields can be made, for a data section that cannot hold objects (the columns of a table)
        fieldsOnly?: boolean;
        // The name of the object it goes in, when it is not made loose
        inObject?: string;
    }>(), {
        fieldsOnly: false,
        inObject: undefined
    });

    const emit = defineEmits<{
        addField: [information: InformationFieldToAdd];
        addObject: [information: InformationObjectToAdd];
    }>();

    const fieldName = ref('');
    const objectName = ref('');

    function addField() {
        const name = fieldName.value.trim();
        if (!name) return;
        emit('addField', { fieldName: name });
        fieldName.value = '';
    }

    function addObject() {
        const name = objectName.value.trim();
        if (!name) return;
        emit('addObject', { objectName: name });
        objectName.value = '';
    }
</script>

<template>
    <div class="detail-add-row">
        <input v-model="fieldName" type="text" class="detail-input" :placeholder="inObject ? `+ New field in ${inObject}` : '+ New field'" @keyup.enter="addField" />
        <button type="button" class="detail-add-button" title="Add field" :disabled="!fieldName.trim()" @click="addField">
            <i class="pi pi-plus" />
        </button>
    </div>
    <div v-if="!fieldsOnly" class="detail-add-row">
        <input v-model="objectName" type="text" class="detail-input" :placeholder="inObject ? `+ New object in ${inObject}` : '+ New object'" @keyup.enter="addObject" />
        <button type="button" class="detail-add-button" title="Add object" :disabled="!objectName.trim()" @click="addObject">
            <i class="pi pi-plus" />
        </button>
    </div>
</template>
