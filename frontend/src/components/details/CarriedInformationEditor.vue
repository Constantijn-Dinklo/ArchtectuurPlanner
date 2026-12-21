<script setup lang="ts">
    import { computed } from 'vue';
    import { useApiStore, type Api } from '../../stores/api.store';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useCarriedInformationService } from '../../services/carriedInformation.service';
    import { useInformationPickingService } from '../../services/informationPicking.service';
    import { getSendingDataSections, type Entry, type InformationPath } from '../../types/resource.type';
    import type { Picked, RowNote, TreeItem } from '../../types/informationTree.types';
    import InformationTree from './InformationTree.vue';
    import InformationTreePicker from './InformationTreePicker.vue';

    // What an api carries, as a tree, and a tree to pick more from what its owner sends on. An object can be opened to
    // see the parts of it the api carries, to leave parts out, and to add what its owner has in it but the api does not
    const props = defineProps<{
        api: Api;
    }>();

    const apiStore = useApiStore();
    const resourceStore = useResourceStore();
    const pickingService = useInformationPickingService();
    const { getEntriesIn, getEntryAt, getMissingWarning, getNotInApi, getFlowsThrough, getUsedEntryIds } = useCarriedInformationService();

    function getName(entry: Entry) {
        return resourceStore.getInformationName(entry.kind, entry.informationId);
    }

    // The entries of the api that something goes through it for
    const usedEntryIds = computed(() => getUsedEntryIds(props.api, getFlowsThrough(props.api.id)));

    // An object is used as well when something in it goes through the api on its own
    function isUsed(entry: Entry): boolean {
        return usedEntryIds.value.has(entry.entryId) || getEntriesIn(props.api, entry.entryId).some(isUsed);
    }

    // A warning about something in an object also shows on the object, so it is seen without opening it
    function getWarning(entry: Entry): string | undefined {
        const own = getMissingWarning(props.api, entry);
        if (own) return own;
        for (const child of getEntriesIn(props.api, entry.entryId)) {
            const warning = getWarning(child);
            if (warning) return `${getName(child)}: ${warning}`;
        }
        return undefined;
    }

    function getNote(entry: Entry): RowNote | undefined {
        const warning = getWarning(entry);
        if (warning) return { text: warning, tone: 'error' };
        return isUsed(entry) ? undefined : { text: 'Nothing goes through this API for it', tone: 'warning' };
    }

    function toItem(entry: Entry): TreeItem<Entry> {
        return {
            key: entry.entryId,
            kind: entry.kind,
            label: getName(entry),
            note: getNote(entry),
            children: getEntriesIn(props.api, entry.entryId).map(toItem),
            data: entry
        };
    }

    const items = computed(() => getEntriesIn(props.api, null).map(toItem));

    // What the owner sends on: the data sections it sends from. What the api carries at the same place is there
    const nodes = computed(() => {
        const owner = resourceStore.getResource(props.api.applicationId);
        if (!owner) return [];
        return getSendingDataSections(owner.type).flatMap(dataSection => pickingService.fromEntries(resourceStore.getLooseEntries(owner, dataSection), {
            isPresent: (_, path) => !!getEntryAt(props.api, path)
        }));
    });

    // What goes in an object the api already carries goes in there
    async function add(picked: Picked[]) {
        for (const { node, into, leaveOut } of picked) {
            const parent = into ? findPicked(into) : undefined;
            await apiStore.addInformation(props.api.id, node.kind, node.informationId, parent?.entryId ?? null,
                leaveOut.map(left => left.entryId).filter((id): id is string => !!id));
        }
    }

    // The entry of the api at the place of an entry of the owner
    function findPicked(node: { entryId?: string }) {
        const path: InformationPath = [];
        for (let entry = resourceStore.getEntry(node.entryId); entry; entry = resourceStore.getEntry(entry.parentEntryId)) {
            path.unshift({ kind: entry.kind, informationId: entry.informationId });
        }
        return getEntryAt(props.api, path);
    }

    function getRemoveTitle(item: TreeItem<Entry>) {
        return item.kind === 'object' ? 'No longer sent through this API, with everything in it' : 'No longer sent through this API';
    }
</script>

<template>
    <div class="carried-information">
        <InformationTree
            :items="items"
            empty="Nothing sent yet"
            :remove-title="getRemoveTitle"
            @remove="item => apiStore.removeInformation(api.id, item.data.entryId)"
        >
            <template #extra="{ item }">
                <i v-if="item.note?.tone === 'error'" class="pi pi-exclamation-triangle missing-icon" />
            </template>
            <!-- What the owner has in the object, but the api does not carry: left out, or new since it was added -->
            <template #inside="{ item }">
                <div v-if="getNotInApi(api, item.data).length" class="not-in-api">
                    <button
                        v-for="missing in getNotInApi(api, item.data)"
                        :key="missing.informationId"
                        type="button"
                        :title="`In ${item.label}, but not sent through this API. Click to add it`"
                        @click="apiStore.addInformation(api.id, missing.kind, missing.informationId, item.data.entryId)"
                    >
                        + {{ missing.kind === 'object' ? '▱ ' : '' }}{{ missing.name }}
                    </button>
                </div>
            </template>
        </InformationTree>

        <InformationTreePicker
            :nodes="nodes"
            placeholder="+ Send through this API…"
            empty-message="The owner has no information to send"
            @add="add"
        />
    </div>
</template>

<style scoped>
.missing-icon {
    color: #dc2626;
    font-size: 10px;
}

.not-in-api {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 4px;
}

.not-in-api button {
    padding: 1px 8px;
    border: 1px dashed #cbd5e1;
    border-radius: 999px;
    background: transparent;

    color: #64748b;
    font-size: 11px;
    cursor: pointer;
}

.not-in-api button:hover {
    border-color: #6366f1;
    color: #4338ca;
}
</style>
