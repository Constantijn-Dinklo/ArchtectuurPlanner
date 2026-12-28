<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useApiStore, type Api } from '../../stores/api.store';
    import { useConnectionStore } from '../../stores/connection.store';
    import { useCanvasEndService, type ConnectionPiece } from '../../services/canvasEnd.service';
    import { usePartService } from '../../services/part.service';
    import { useCarriedInformationService } from '../../services/carriedInformation.service';
    import { getProblemSummary, getSeverity, useInformationProblemsService } from '../../services/informationProblems.service';
    import { useFlowItemsService, type FlowItem } from '../../services/flowItems.service';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { getConnectionKindInfo, type Connection } from '../../types/connection.types';
    import type { Entry } from '../../types/resource.type';
    import type { TreeItem } from '../../types/informationTree.types';
    import InformationTree from './InformationTree.vue';

    // The connections of one edge, as cards. A connection is shown per piece: writing to two files of a file location
    // is two cards, one per file, though it is one connection. A card can be opened: how the information gets there
    // (its kind), and what goes through it
    const props = defineProps<{
        sourceId: string;
        targetId: string;
        connectionIds: string[];
    }>();

    // A card: one piece of a connection
    interface EdgeCard {
        key: string;
        icon: string;
        label: string;
        detail?: string;
        connection: Connection;
        piece: ConnectionPiece;
    }

    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const { getConnectionPieces } = useCanvasEndService();
    const { getEntriesIn, getUsedEntryIds } = useCarriedInformationService();
    const { getApiEntryProblems } = useInformationProblemsService();
    const partService = usePartService();
    const { getFlowItems } = useFlowItemsService();
    const resourceStore = useResourceStore();

    // The name of the part of a piece, e.g. the file it writes to
    function getPartName(piece: ConnectionPiece) {
        return piece.partId ? partService.getPart(piece.partId)?.name ?? 'Unknown' : undefined;
    }

    const cards = computed<EdgeCard[]>(() => props.connectionIds.flatMap((id): EdgeCard[] => {
        const connection = connectionStore.getConnection(id);
        if (!connection) return [];
        const kind = getConnectionKindInfo(connection.kind);
        const way = connection.kind === 'api' ? apiStore.getApi(connection.apiId)?.url : connection.description;
        return getConnectionPieces(connection)
            .filter(piece => piece.sourceId === props.sourceId && piece.targetId === props.targetId)
            .sort((a, b) => (getPartName(a) ?? '').localeCompare(getPartName(b) ?? ''))
            .map(piece => ({
                key: `${id}:${piece.partId ?? ''}`,
                icon: kind.icon,
                label: kind.label,
                detail: [getPartName(piece), way].filter(Boolean).join(' · ') || undefined,
                connection,
                piece
            }));
    }));

    // <-- What goes through a piece: its flows -->
    // A row per piece of information. What goes along in an object comes below it, further in
    interface RowItem extends FlowItem {
        // Where the api carries it; undefined without an api, or when the api does not carry it
        apiEntry?: Entry;
        children: RowItem[];
    }

    // As a tree, with the same problems of what the api carries as on the api card. What does not go through this
    // connection, but does through another one, is no problem: it is only shown for context, in grey
    function toTreeItem(card: EdgeCard, item: RowItem): TreeItem<RowItem> {
        const api = getApiOf(card);
        const problemSummary = api && item.apiEntry && getProblemSummary(getApiEntryProblems(api, item.apiEntry));
        return {
            key: item.key,
            kind: item.kind,
            label: item.label,
            muted: !item.flowIds.length && !problemSummary,
            problemSummary,
            children: item.children.map(child => toTreeItem(card, child)),
            data: item
        };
    }

    // What goes through the connection, with everything else the api carries next to it: what does not go through it has
    // no flows. What goes through on its own is not repeated in the object it is in in the api, unless it has a problem there
    function withCarried(passed: RowItem[], api: Api, parentEntryId: string | null, usedEntryIds: Set<string>): RowItem[] {
        const entries = getEntriesIn(api, parentEntryId);
        const isShown = (entry: Entry): boolean => !usedEntryIds.has(entry.entryId) ||
            getApiEntryProblems(api, entry).length > 0 || getEntriesIn(api, entry.entryId).some(isShown);
        return [
            ...passed.map(item => {
                const entry = entries.find(candidate => candidate.informationId === item.informationId);
                return entry ? { ...item, apiEntry: entry, children: withCarried(item.children, api, entry.entryId, usedEntryIds) } : item;
            }),
            ...entries
                .filter(entry => isShown(entry) && !passed.some(item => item.informationId === entry.informationId))
                .map(entry => ({
                    key: entry.entryId,
                    kind: entry.kind,
                    informationId: entry.informationId,
                    label: resourceStore.getInformationName(entry.kind, entry.informationId),
                    flowIds: [],
                    apiEntry: entry,
                    children: withCarried([], api, entry.entryId, usedEntryIds)
                }))
        ];
    }

    // The api an api connection goes through
    function getApiOf(card: EdgeCard) {
        return 'apiId' in card.connection ? apiStore.getApi(card.connection.apiId) : undefined;
    }

    function getItems(card: EdgeCard): TreeItem<RowItem>[] {
        return getRows(card).map(item => toTreeItem(card, item));
    }

    function getRows(card: EdgeCard): RowItem[] {
        const passed = getFlowItems(card.piece.flows);
        const api = getApiOf(card);
        if (!api) return passed;
        return withCarried(passed, api, null, getUsedEntryIds(api, card.piece.flows));
    }

    // Whether any information is known to go through it
    function hasInformation(card: EdgeCard) {
        return card.piece.flows.length > 0;
    }

    // Every card starts collapsed
    const expandedCards = ref<Set<string>>(new Set());

    function toggleCard(card: EdgeCard) {
        const expanded = new Set(expandedCards.value);
        if (expanded.has(card.key)) {
            expanded.delete(card.key);
        } else {
            expanded.add(card.key);
        }
        expandedCards.value = expanded;
    }
</script>

<template>
    <section v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>Connections</span>
            <span class="detail-count">{{ cards.length }}</span>
        </div>

        <div
            v-if="!cards.length"
            class="detail-empty"
        >
            No connections
        </div>

        <div
            v-for="card in cards"
            :key="card.key"
            class="edge-connection"
        >
            <div
                role="button"
                tabindex="0"
                class="edge-connection-header"
                :class="card.connection.kind === 'unknown' && getSeverity('unknownWay')"
                @click="toggleCard(card)"
                @keydown.enter="toggleCard(card)"
            >
                <i
                    class="pi pi-chevron-right expand-icon"
                    :class="{ expanded: expandedCards.has(card.key) }"
                />
                <i :class="card.icon" class="connection-icon" />
                <span class="connection-label">{{ card.label }}</span>
                <span
                    v-if="card.detail"
                    class="connection-detail"
                    :title="card.detail"
                >
                    {{ card.detail }}
                </span>

                <span
                    v-if="!hasInformation(card)"
                    class="nothing-sent-icon"
                    :class="getSeverity('nothingSent')"
                    title="No known information goes through this connection"
                >
                    <i class="pi pi-exclamation-triangle" />
                </span>
            </div>

            <div
                v-if="expandedCards.has(card.key)"
                class="edge-connection-body"
            >
                <template v-if="card.connection">
                    <!-- Only shown, not changed here for now: how it goes is in the header, the api below -->
                    <div v-if="card.connection.description" class="connection-description">
                        {{ card.connection.description }}
                    </div>

                    <!-- An api connection: the api it goes through -->
                    <div v-if="getApiOf(card)" class="api-row">
                        <i class="pi pi-globe api-row-icon" />
                        <span class="api-row-url" :title="getApiOf(card)!.url">{{ getApiOf(card)!.url }}</span>
                    </div>

                    <!-- What goes through it: a row per piece of information -->
                    <InformationTree
                        :items="getItems(card)"
                        empty="Nothing goes through it yet"
                    />
                </template>

            </div>
        </div>
    </section>
</template>

<style scoped>
.edge-connection {
    margin-bottom: 6px;

    border: 1px solid #e2e8f0;
    border-radius: 8px;
    background: #ffffff;
}

.edge-connection-header {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 30px;
    padding: 0 8px;

    border: 0;
    border-radius: 8px;
    background: transparent;

    color: #1e293b;
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
}

.edge-connection-header:hover {
    background: #f8fafc;
}

/* Nobody knows yet how it gets there */
.edge-connection-header.error {
    color: #b91c1c;
}

.edge-connection-header.error .connection-icon {
    color: #dc2626;
}

.edge-connection-header.warning {
    color: #92400e;
}

.edge-connection-header.warning .connection-icon {
    color: #d97706;
}

.expand-icon {
    flex: 0 0 auto;
    color: #94a3b8;
    font-size: 9px;

    transition: transform 0.15s ease;
}

.expand-icon.expanded {
    transform: rotate(90deg);
}

.connection-icon {
    flex: 0 0 auto;
    color: #64748b;
    font-size: 11px;
}

.connection-label {
    flex: 0 0 auto;
    font-weight: 600;
}

.connection-detail {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    color: #64748b;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.nothing-sent-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    margin-left: auto;

    width: 20px;
    height: 20px;
    border-radius: 50%;

    font-size: 10px;
    cursor: help;
}

.nothing-sent-icon.error {
    background: #fee2e2;
    color: #dc2626;
}

.nothing-sent-icon.warning {
    background: #fef3c7;
    color: #d97706;
}

.edge-connection-body {
    padding: 2px 8px 8px;
    border-top: 1px solid #f1f5f9;
}

.connection-description {
    margin-top: 6px;

    color: #64748b;
    font-size: 11px;
    line-height: 1.4;
}

.api-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    padding: 4px 0;
    border-bottom: 1px solid #f1f5f9;

    color: #475569;
    font-size: 11px;
}

.api-row-icon {
    color: #64748b;
    font-size: 11px;
}

.api-row-url {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.information-row {
    font-size: 11px;
}

.information-row.not-here .detail-row-name {
    color: #94a3b8;
    font-style: italic;
}

.object-icon {
    color: #6366f1;
    font-size: 11px;
}
</style>
