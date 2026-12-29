<script setup lang="ts" generic="T">
    import type { PickGroup, PickNode, Picked, SendPicked, TreeItem } from '../../types/informationTree.types';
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
        // The title of the nodes in the picker, next to an extra group
        pickTitle?: string;
        // A group of its own in the picker, picked for something else. Only together with send
        extra?: PickGroup;
        // Saves the picks while the picker stays open; without it they are emitted (add)
        send?: SendPicked;
        allowNew?: boolean;
        // The title of the remove button of a row; no button when it returns nothing
        removeTitle?: (item: TreeItem<T>) => string | undefined;
    }>(), {
        pickPlaceholder: '+ Add…',
        pickEmpty: 'Nothing to add',
        pickTitle: undefined,
        extra: undefined,
        send: undefined,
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
    <InformationTreePicker
        :nodes="nodes"
        :placeholder="pickPlaceholder"
        :empty-message="pickEmpty"
        :title="pickTitle"
        :extra="extra"
        :send="send"
        @add="picked => emit('add', picked)"
    />
    <NewInformationRow
        v-if="allowNew"
        @add-field="information => 'fieldName' in information && emit('addNew', 'field', information.fieldName)"
        @add-object="information => 'objectName' in information && emit('addNew', 'object', information.objectName)"
    />
</template>
