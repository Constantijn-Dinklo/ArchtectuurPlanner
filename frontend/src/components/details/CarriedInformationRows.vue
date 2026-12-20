<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { useApiStore, type Api } from '../../stores/api.store';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useCarriedInformationService } from '../../services/carriedInformation.service';
    import type { RowNote } from '../../services/dataSectionInformation.service';
    import type { Entry } from '../../types/resource.type';

    // What an api carries, as rows. An object can be opened to see the parts of it the api carries, to leave parts out,
    // and to add what its owner has in it but the api does not carry
    const props = defineProps<{
        api: Api;
        // The entries of the api that something goes through it for
        usedEntryIds: Set<string>;
        // The object these rows are in; undefined for what the api carries on its own
        parentEntry?: Entry;
    }>();

    const apiStore = useApiStore();
    const resourceStore = useResourceStore();
    const { getEntriesIn, getMissingWarning, getNotInApi } = useCarriedInformationService();

    function getName(entry: Entry) {
        return resourceStore.getInformationName(entry.kind, entry.informationId);
    }

    // An object is used as well when something in it goes through the api on its own
    function isUsed(entry: Entry): boolean {
        return props.usedEntryIds.has(entry.entryId) || getEntriesIn(props.api, entry.entryId).some(isUsed);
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
        if (warning) return { text: warning, tone: 'warning' };
        return isUsed(entry) ? undefined : { text: 'Nothing goes through this API for it', tone: 'unused' };
    }

    const rows = computed(() => getEntriesIn(props.api, props.parentEntry?.entryId ?? null).map(entry => ({
        entry,
        name: getName(entry),
        count: getEntriesIn(props.api, entry.entryId).length,
        note: getNote(entry)
    })));

    const notInApi = computed(() => props.parentEntry ? getNotInApi(props.api, props.parentEntry) : []);

    const expanded = ref(new Set<string>());

    function toggle(entry: Entry) {
        if (entry.kind !== 'object') return;
        const next = new Set(expanded.value);
        if (next.has(entry.entryId)) next.delete(entry.entryId);
        else next.add(entry.entryId);
        expanded.value = next;
    }
</script>

<template>
    <div v-if="!rows.length" class="detail-empty">{{ parentEntry ? 'Nothing in it is sent through this API' : 'Nothing sent yet' }}</div>

    <template v-for="row in rows" :key="row.entry.entryId">
        <div
            class="detail-row carried-row"
            :class="[row.note?.tone, { expandable: row.entry.kind === 'object' }]"
            :title="row.note?.text"
            @click="toggle(row.entry)"
        >
            <template v-if="row.entry.kind === 'object'">
                <i class="pi pi-chevron-right expand-icon" :class="{ expanded: expanded.has(row.entry.entryId) }" />
                <span class="object-icon">▱</span>
            </template>
            <span class="detail-row-name">{{ row.name }}</span>
            <i v-if="row.note?.tone === 'warning'" class="pi pi-exclamation-triangle" />
            <span v-if="row.entry.kind === 'object'" class="detail-count">{{ row.count }}</span>
            <button
                type="button"
                class="detail-delete-button"
                :title="row.entry.kind === 'object' ? 'No longer sent through this API, with everything in it' : 'No longer sent through this API'"
                @click.stop="apiStore.removeInformation(api.id, row.entry.entryId)"
            >
                ×
            </button>
        </div>

        <div v-if="expanded.has(row.entry.entryId)" class="object-contents">
            <CarriedInformationRows :api="api" :used-entry-ids="usedEntryIds" :parent-entry="row.entry" />
        </div>
    </template>

    <div v-if="parentEntry && notInApi.length" class="not-in-api">
        <button
            v-for="item in notInApi"
            :key="item.informationId"
            type="button"
            :title="`In ${getName(parentEntry)}, but not sent through this API. Click to add it`"
            @click="apiStore.addInformation(api.id, item.kind, item.informationId, parentEntry.entryId)"
        >
            + {{ item.kind === 'object' ? '▱ ' : '' }}{{ item.name }}
        </button>
    </div>
</template>

<style scoped>
.carried-row.expandable {
    cursor: pointer;
}

.carried-row.warning .detail-row-name,
.carried-row.warning .pi-exclamation-triangle {
    color: #dc2626;
}

.carried-row .pi-exclamation-triangle {
    font-size: 10px;
}

.carried-row.unused .detail-row-name {
    color: #b45309;
}

.expand-icon {
    color: #94a3b8;
    font-size: 9px;
    transition: transform 0.15s ease;
}

.expand-icon.expanded {
    transform: rotate(90deg);
}

.object-icon {
    color: #94a3b8;
}

.object-contents {
    margin: 0 0 4px 12px;
    padding-left: 8px;
    border-left: 1px solid #e2e8f0;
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
