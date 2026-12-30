<script setup lang="ts">
    import { computed } from 'vue';
    import { vCollapsible } from '../../directives/collapsible';
    import { usePartService } from '../../services/part.service';
    import { getSeverity } from '../../services/informationProblems.service';
    import { useInformationSourceService } from '../../services/informationSource.service';
    import { getConnectionKindInfo, getConnectionKindRule, type Connection } from '../../types/connection.types';

    const props = defineProps<{
        connections: Connection[];
    }>();

    const partService = usePartService();
    const informationSourceService = useInformationSourceService();

    function getName(partId: string) {
        return partService.getPartLabel(partId);
    }

    interface ConnectionRow {
        key: string;
        connections: Connection[];
        route: string;
        description: string;
        icon: string;
        unknown: boolean;
    }

    function isStore(connection: Connection, end: 'sourceResource' | 'targetResource') {
        const oneEndIs: readonly string[] | undefined = getConnectionKindRule(connection.kind).oneEndIs;
        return !!oneEndIs?.includes(connection[end].type);
    }

    const rows = computed<ConnectionRow[]>(() => {
        const result = new Map<string, ConnectionRow>();
        for (const connection of props.connections) {
            const storeEnd = isStore(connection, 'sourceResource') ? 'sourceResource' : isStore(connection, 'targetResource') ? 'targetResource' : undefined;
            if (!storeEnd) {
                result.set(connection.id, {
                    key: connection.id,
                    connections: [connection],
                    route: `${getName(connection.sourceResource.id)} → ${getName(connection.targetResource.id)}`,
                    description: informationSourceService.describeConnection(connection),
                    icon: getConnectionKindInfo(connection.kind).icon,
                    unknown: connection.kind === 'unknown'
                });
                continue;
            }

            const storeId = connection[storeEnd].id;
            const otherId = connection[storeEnd === 'sourceResource' ? 'targetResource' : 'sourceResource'].id;
            const key = `${connection.kind}:${otherId}:${storeId}`;
            const row = result.get(key) ?? {
                key,
                connections: [],
                route: '',
                description: '',
                icon: getConnectionKindInfo(connection.kind).icon,
                unknown: false
            };
            row.connections.push(connection);
            const reads = row.connections.some(item => isStore(item, 'sourceResource'));
            const writes = row.connections.some(item => isStore(item, 'targetResource'));
            row.route = reads && writes
                ? `${getName(otherId)} ⇄ ${getName(storeId)}`
                : reads ? `${getName(storeId)} → ${getName(otherId)}` : `${getName(otherId)} → ${getName(storeId)}`;
            row.description = `${getConnectionKindInfo(connection.kind).label}, ${reads && writes ? 'reads & writes' : reads ? 'reads' : 'writes'}`;
            result.set(key, row);
        }
        return [...result.values()];
    });
</script>

<template>
    <section v-collapsible class="detail-section">
        <div class="detail-section-title">
            <span>Connections</span>
            <span class="detail-count">{{ rows.length }}</span>
        </div>

        <div
            v-if="!connections.length"
            class="detail-empty"
        >
            No connections
        </div>

        <div
            v-for="row in rows"
            :key="row.key"
            class="detail-row"
            :class="row.unknown && getSeverity('unknownKind')"
            :title="row.description"
        >
            <i :class="row.icon" class="detail-row-icon" />
            <span class="detail-row-name connection-name">
                <span class="connection-route">{{ row.route }}</span>
                <span class="connection-kind">{{ row.description }}</span>
            </span>
        </div>
    </section>
</template>

<style scoped>
.connection-name {
    display: flex;
    flex-direction: column;
}

.connection-route {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.connection-kind {
    overflow: hidden;

    color: #94a3b8;
    font-size: 10px;
    white-space: nowrap;
    text-overflow: ellipsis;
}

/* Nobody knows yet how it gets there */
.detail-row.error .detail-row-icon,
.detail-row.error .connection-kind {
    color: #dc2626;
}

.detail-row.warning .detail-row-icon,
.detail-row.warning .connection-kind {
    color: #d97706;
}
</style>
