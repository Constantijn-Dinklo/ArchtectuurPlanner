<script setup lang="ts">
    import { computed, ref } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { useApiStore, type Api } from '../../stores/api.store';
    import { useConnectionStore } from '../../stores/connection.store';
    import { useInformationFlowStore } from '../../stores/information/informationFlow.store';
    import { useCanvasEndService, type ConnectionPiece } from '../../services/canvasEnd.service';
    import { usePartService } from '../../services/part.service';
    import { useCarriedInformationService } from '../../services/carriedInformation.service';
    import { useFlowItemsService, type FlowItem } from '../../services/flowItems.service';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { getConnectionKindInfo, getKindOptions, type Connection, type ConnectionKind } from '../../types/connection.types';
    import type { Entry } from '../../types/resource.type';
    import { ToggleSwitch } from 'primevue';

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
    const informationFlowStore = useInformationFlowStore();
    const { getConnectionPieces } = useCanvasEndService();
    const { getEntriesIn, getMissingWarning, getUsedEntryIds } = useCarriedInformationService();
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
        // What the api carries, when it does not go through this connection
        apiEntry?: Entry;
        children: RowItem[];
    }

    interface InformationRow extends RowItem {
        depth: number;
    }

    function toRows(items: RowItem[], depth = 0): InformationRow[] {
        return items.flatMap(item => [{ ...item, depth }, ...toRows(item.children, depth + 1)]);
    }

    // What goes through the connection, with what the api carries next to it: in an object the parts of it that do not go
    // through. What goes through on its own is not repeated in the object it is in in the api
    function withCarried(passed: RowItem[], api: Api, parentEntryId: string | null, usedEntryIds: Set<string>): RowItem[] {
        const entries = getEntriesIn(api, parentEntryId);
        const isShown = (entry: Entry): boolean => !usedEntryIds.has(entry.entryId) || getEntriesIn(api, entry.entryId).some(isShown);
        return [
            ...passed.map(item => {
                const entry = entries.find(candidate => candidate.informationId === item.informationId);
                return entry ? { ...item, children: withCarried(item.children, api, entry.entryId, usedEntryIds) } : item;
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

    // What the api carries is shown on request, next to what goes through this connection: what does not go through it
    // has no flows. What an api carries is changed in the APIs of its application
    const shownApiContents = ref<Set<string>>(new Set());

    function toggleApiContents(card: EdgeCard) {
        const shown = new Set(shownApiContents.value);
        if (shown.has(card.key)) shown.delete(card.key);
        else shown.add(card.key);
        shownApiContents.value = shown;
    }

    function getRows(card: EdgeCard): InformationRow[] {
        const passed = getFlowItems(card.piece.flows);
        const api = getApiOf(card);
        if (!api || !shownApiContents.value.has(card.key)) return toRows(passed);
        return toRows(withCarried(passed, api, null, getUsedEntryIds(api, card.piece.flows)));
    }

    function getRowTitle(card: EdgeCard, item: RowItem) {
        const api = getApiOf(card);
        if (!api || !item.apiEntry) return undefined;
        return getMissingWarning(api, item.apiEntry) ?? 'The API carries this, but it does not go through this connection';
    }

    // Removing one piece of information: its flows, and for an object those of what goes along in it. The connection stays
    function removePassedAlong(item: FlowItem) {
        informationFlowStore.removeFlows(item.flowIds);
    }

    // The other pieces of the same connection, e.g. the other files of the file location it writes to: how it goes and
    // its description are shared with them
    function getSharedWith(card: EdgeCard) {
        return getConnectionPieces(card.connection)
            .filter(piece => piece.partId !== card.piece.partId)
            .map(piece => getPartName(piece))
            .filter((name): name is string => !!name);
    }

    // <-- How it gets there: the kind. An api connection goes through one api of its source -->
    function getSourceApis(connection: Connection) {
        return apiStore.getApplicationApis(connection.source.id);
    }

    // The kind chosen in the card, before an api is picked for it
    const pendingApiKind = ref<Set<string>>(new Set());

    function chooseKind(connection: Connection, kind: ConnectionKind) {
        if (kind === 'api') {
            pendingApiKind.value = new Set([...pendingApiKind.value, connection.id]);
            return;
        }
        pendingApiKind.value.delete(connection.id);
        connectionStore.updateConnection(connection.id, { kind });
    }

    function chooseApi(connection: Connection, apiId: string) {
        if (!apiId) return;
        pendingApiKind.value.delete(connection.id);
        connectionStore.updateConnection(connection.id, { kind: 'api', apiId });
    }

    function shownKind(connection: Connection) {
        return pendingApiKind.value.has(connection.id) ? 'api' : connection.kind;
    }

    function updateDescription(connection: Connection, description: string) {
        if (description !== connection.description) connectionStore.updateConnection(connection.id, { description });
    }

    // Removing asks for a second click. A card of a part (e.g. a file) removes what goes to or from that part; the
    // connection goes as well when nothing else goes through it. Any other card removes the connection, with everything
    // that goes through it
    const confirmingRemove = ref<string>();

    async function onRemoveClick(card: EdgeCard) {
        if (confirmingRemove.value !== card.key) {
            confirmingRemove.value = card.key;
            return;
        }
        confirmingRemove.value = undefined;
        if (!card.piece.partId) {
            await connectionStore.deleteConnection(card.connection.id);
            return;
        }
        const isLast = getConnectionPieces(card.connection).length === 1;
        if (isLast) {
            await connectionStore.deleteConnection(card.connection.id);
            return;
        }
        await informationFlowStore.removeFlows(getFlowItems(card.piece.flows).flatMap(item => item.flowIds));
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
                :class="{ unknown: card.connection.kind === 'unknown' }"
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
                    class="no-information-warning"
                    title="No known information goes through this connection"
                >
                    <i class="pi pi-exclamation-triangle" />
                </span>

                <button
                    type="button"
                    class="remove-connection-button"
                    :class="{ confirming: confirmingRemove === card.key }"
                    :title="card.piece.partId ? `Remove the connection to ${getPartName(card.piece)}` : 'Remove the connection'"
                    @click.stop="onRemoveClick(card)"
                >
                    <i class="pi pi-trash" />
                    <span v-if="confirmingRemove === card.key">Click again: also removes what goes through it</span>
                </button>
            </div>

            <div
                v-if="expandedCards.has(card.key)"
                class="edge-connection-body"
            >
                <template v-if="card.connection">
                    <!-- How the information gets there -->
                    <label class="connection-setting">
                        <span>How</span>
                        <select
                            class="detail-select"
                            :value="shownKind(card.connection)"
                            @change="chooseKind(card.connection, ($event.target as HTMLSelectElement).value as ConnectionKind)"
                        >
                            <option v-for="option in getKindOptions(card.connection.source.type, card.connection.target.type, card.connection.kind)" :key="option.kind" :value="option.kind">
                                {{ option.label }}
                            </option>
                        </select>
                    </label>

                    <label v-if="shownKind(card.connection) === 'api'" class="connection-setting">
                        <span>API</span>
                        <select
                            class="detail-select"
                            :class="{ 'needs-choice': card.connection.kind !== 'api' }"
                            :value="card.connection.kind === 'api' ? card.connection.apiId : ''"
                            @change="chooseApi(card.connection, ($event.target as HTMLSelectElement).value)"
                        >
                            <option value="" disabled>
                                {{ getSourceApis(card.connection).length ? 'Choose the API' : 'The source has no APIs' }}
                            </option>
                            <option v-for="api in getSourceApis(card.connection)" :key="api.id" :value="api.id">
                                {{ api.url }}
                            </option>
                        </select>
                    </label>

                    <label class="connection-setting">
                        <span>Description</span>
                        <input
                            :value="card.connection.description"
                            type="text"
                            class="detail-input"
                            placeholder="e.g. weekly export"
                            @change="updateDescription(card.connection, ($event.target as HTMLInputElement).value)"
                        />
                    </label>

                    <!-- How it goes and the description belong to the connection, so they are the same for its other parts -->
                    <div v-if="getSharedWith(card).length" class="passed-along-hint">
                        How and the description are shared with: {{ getSharedWith(card).join(', ') }}
                    </div>

                    <!-- An api connection: the api, and on request everything it carries -->
                    <div v-if="getApiOf(card)" class="api-row">
                        <i class="pi pi-globe api-row-icon" />
                        <span class="api-row-url" :title="getApiOf(card)!.url">{{ getApiOf(card)!.url }}</span>
                        <label class="api-row-toggle" title="Also show what the API carries but does not go through this connection">
                            <span>All in API</span>
                            <ToggleSwitch
                                :model-value="shownApiContents.has(card.key)"
                                class="api-row-switch"
                                @update:model-value="toggleApiContents(card)"
                            />
                        </label>
                    </div>

                    <!-- What goes through it: a row per piece of information -->
                    <div v-if="!getRows(card).length" class="detail-empty">Nothing goes through it yet</div>
                    <div
                        v-for="item in getRows(card)"
                        :key="item.key"
                        class="detail-row information-row"
                        :class="{ 'not-here': !item.flowIds.length }"
                        :style="{ paddingLeft: item.depth ? `${8 + item.depth * 14}px` : undefined }"
                        :title="getRowTitle(card, item)"
                    >
                        <span v-if="item.kind === 'object'" class="object-icon">▱</span>
                        <span class="detail-row-name">{{ item.label }}</span>
                        <button
                            v-if="item.flowIds.length"
                            type="button"
                            class="detail-delete-button"
                            title="Remove: this no longer goes through the connection"
                            @click="removePassedAlong(item)"
                        >
                            ×
                        </button>
                    </div>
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
.edge-connection-header.unknown {
    color: #92400e;
}

.edge-connection-header.unknown .connection-icon {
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

.no-information-warning {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    margin-left: auto;

    width: 20px;
    height: 20px;
    border-radius: 50%;

    background: #fef3c7;
    color: #d97706;
    font-size: 10px;
    cursor: help;
}

.edge-connection-body {
    padding: 2px 8px 8px;
    border-top: 1px solid #f1f5f9;
}

.connection-setting {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;

    color: #64748b;
    font-size: 11px;
}

.connection-setting > span {
    flex: 0 0 70px;
}

.connection-setting .detail-select,
.connection-setting .detail-input {
    flex: 1;
    min-width: 0;
}

.connection-setting .needs-choice {
    border-color: #fcd34d;
    background: #fffbeb;
    color: #b45309;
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

.api-row-toggle {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;

    color: #64748b;
    font-size: 10px;
    cursor: pointer;
}

.api-row-switch {
    transform: scale(0.75);
    transform-origin: right center;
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

.passed-along-hint {
    margin-top: 6px;

    color: #94a3b8;
    font-size: 10px;
    line-height: 1.4;
}

.remove-connection-button {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 5px;
    margin-left: 4px;
    padding: 2px 6px;

    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;

    color: #94a3b8;
    font: inherit;
    font-size: 10px;
    cursor: pointer;
}

.remove-connection-button:hover,
.remove-connection-button.confirming {
    border-color: #fca5a5;
    background: #fef2f2;
    color: #b91c1c;
}
</style>
