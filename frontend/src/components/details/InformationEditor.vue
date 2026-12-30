<script setup lang="ts" generic="T">
    import type { PickGroup, PickNode, SendPicked, TreeItem } from '../../types/informationTree.types';
    import InformationTree from './InformationTree.vue';
    import InformationTreePicker from './InformationTreePicker.vue';
    import NewInformationRow from './NewInformationRow.vue';

    withDefaults(defineProps<{
        items: TreeItem<T>[];
        nodes: PickNode[];
        emptyText: string;
        pickPlaceholder?: string;
        pickEmpty?: string;
        // Only shown next to an extra group
        pickTitle?: string;
        // A second group in the picker, that does something else with what is picked
        extra?: PickGroup;
        send: SendPicked;
        allowNew?: boolean;
        // No remove button when it returns nothing
        removeTitle?: (item: TreeItem<T>) => string | undefined;
    }>(), {
        pickPlaceholder: '+ Add…',
        pickEmpty: 'Nothing to add',
        pickTitle: undefined,
        extra: undefined,
        allowNew: false,
        removeTitle: () => 'Remove'
    });

    const emit = defineEmits<{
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
    />
    <NewInformationRow
        v-if="allowNew"
        @add-field="information => 'fieldName' in information && emit('addNew', 'field', information.fieldName)"
        @add-object="information => 'objectName' in information && emit('addNew', 'object', information.objectName)"
    />
</template>
