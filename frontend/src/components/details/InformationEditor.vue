<script setup lang="ts" generic="T">
    import type { PickNode, Picked, TreeItem } from '../../types/informationTree.types';
    import InformationTree from './InformationTree.vue';
    import InformationTreePicker from './InformationTreePicker.vue';
    import NewInformationRow from './NewInformationRow.vue';

    // A list of information with a way to add to it: the information as a tree, a tree to pick more from, and
    // optionally inputs to make new information. What can be picked and where it is saved is up to the parent
    withDefaults(defineProps<{
        items: TreeItem<T>[];
        nodes: PickNode[];
        emptyText: string;
        pickPlaceholder?: string;
        pickEmpty?: string;
        allowNew?: boolean;
        // The title of the remove button of a row; no button when it returns nothing
        removeTitle?: (item: TreeItem<T>) => string | undefined;
    }>(), {
        pickPlaceholder: '+ Add…',
        pickEmpty: 'Nothing to add',
        allowNew: false,
        removeTitle: () => 'Remove'
    });

    const emit = defineEmits<{
        add: [picked: Picked[]];
        remove: [item: TreeItem<T>];
        addNew: [kind: 'field' | 'object', name: string];
    }>();
</script>

<template>
    <InformationTree :items="items" :empty="emptyText" :remove-title="removeTitle" @remove="item => emit('remove', item)" />
    <InformationTreePicker :nodes="nodes" :placeholder="pickPlaceholder" :empty-message="pickEmpty" @add="picked => emit('add', picked)" />
    <NewInformationRow
        v-if="allowNew"
        @add-field="information => 'fieldName' in information && emit('addNew', 'field', information.fieldName)"
        @add-object="information => 'objectName' in information && emit('addNew', 'object', information.objectName)"
    />
</template>
