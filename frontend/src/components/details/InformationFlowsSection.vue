<script setup lang="ts">
    import { computed, ref, watch } from 'vue';
    import { useConnectionStore } from '../../stores/connection.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { useInformationFlowStore, type InformationFlow, type PickToSend } from '../../stores/information/informationFlow.store';
    import { useCarriedInformationService } from '../../services/carriedInformation.service';
    import { useFlowItemsService, type FlowItem } from '../../services/flowItems.service';
    import { usePartService } from '../../services/part.service';
    import { useInformationSourceService } from '../../services/informationSource.service';
    import { useInformationPickingService } from '../../services/informationPicking.service';
    import { useFlowRepairService } from '../../services/flowRepair.service';
    import { useApiStore } from '../../stores/api.store';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { Select } from 'primevue';
    import { useConnectionParts, type PartOption } from '../../services/connectionParts.service';
    import type { ConnectionEnd, ConnectionEndTarget } from '../../types/connectionEnd.types';
    import type { PickGroup, PickNode, Picked, TreeItem } from '../../types/informationTree.types';
    import { getConnectionKindRule, type Connection, type ConnectionInput, type ConnectionKind, type PartType } from '../../types/connection.types';
    import { getReceivingDataSection, getSendingDataSection, receivesOnlyFields, type Entry } from '../../types/resource.type';
    import ConnectedResourcesSection from './ConnectedResourcesSection.vue';

    const props = defineProps<{
        resourceId: string;
        direction: 'incoming' | 'outgoing';
    }>();

    interface FlowEnd extends ConnectionEnd {
        flows: InformationFlow[];
    }

    const connectionStore = useConnectionStore();
    const informationFlowStore = useInformationFlowStore();
    const partService = usePartService();
    const informationSourceService = useInformationSourceService();
    const pickingService = useInformationPickingService();
    const apiStore = useApiStore();
    const resourceStore = useResourceStore();
    const connectionParts = useConnectionParts();
    const { getFlowItems } = useFlowItemsService();
    const { carries } = useCarriedInformationService();
    const { getEntryHint, getArrivingFlows } = useDataSectionInformationService();
    const flowRepairService = useFlowRepairService();

    const isIncoming = computed(() => props.direction === 'incoming');

    function getEnds(otherId: string): [string, string] {
        return isIncoming.value ? [otherId, props.resourceId] : [props.resourceId, otherId];
    }

    function getOtherId(sourceResourceId: string, targetResourceId: string) {
        if (sourceResourceId === targetResourceId) return undefined;
        if (isIncoming.value) return targetResourceId === props.resourceId ? sourceResourceId : undefined;
        return sourceResourceId === props.resourceId ? targetResourceId : undefined;
    }

    function isPerConnection(partId: string) {
        const type = partService.getPart(partId)?.type;
        return type === 'application' || type === 'external' || type === 'script';
    }

    const isScript = computed(() => partService.getPart(props.resourceId)?.type === 'script');

    const pending = ref<ConnectionEndTarget[]>([]);
    watch(() => props.resourceId, () => { pending.value = []; });

    const ends = computed<FlowEnd[]>(() => {
        const byKey = new Map<string, FlowEnd>();

        function getEnd(otherEnd: ConnectionEndTarget) {
            const key = `${otherEnd.resourceId}:${otherEnd.connectionId ?? ''}`;
            const end: FlowEnd = byKey.get(key) ?? {
                ...otherEnd,
                key,
                items: [],
                flows: []
            };
            byKey.set(key, end);
            return end;
        }

        function getConnectionEnd(otherId: string, connection: Connection | undefined) {
            if (!connection || !getConnectionKindRule(connection.kind).carriesInformation || !isPerConnection(otherId)) return getEnd({ resourceId: otherId });
            return getEnd({
                resourceId: otherId,
                connectionId: connection.id,
                connectionKind: connection.kind,
                apiId: connection.kind === 'api' ? connection.apiId : null
            });
        }

        function addFlow(flow: InformationFlow) {
            const otherId = getOtherId(flow.sourceInformationSection.resourceId, flow.targetInformationSection.resourceId);
            if (!otherId) return;
            getConnectionEnd(otherId, connectionStore.getConnection(flow.connectionId)).flows.push(flow);
        }

        // The connections first, so they keep their order when information is added
        for (const connection of connectionStore.connections) {
            const otherId = getOtherId(connection.sourceResource.id, connection.targetResource.id);
            if (otherId) getConnectionEnd(otherId, connection);
        }
        informationFlowStore.flows.forEach(addFlow);

        pending.value.forEach(getEnd);

        for (const end of byKey.values()) end.items = getFlowItems(end.flows).map(toTreeItem);
        return [...byKey.values()];
    });

    function getPartSpec(otherId: string, partEnds: ConnectionEnd[]) {
        const [sourceResourceId, targetResourceId] = getEnds(otherId);
        return connectionParts.forResource(otherId, partEnds, () => connectionParts.connectionTypes(otherId, sourceResourceId, targetResourceId, partEnds));
    }

    // <-- What can go on an end -->

    function toTreeItem(item: FlowItem): TreeItem<string[]> {
        return { key: item.key, kind: item.kind, label: item.label, data: item.flowIds, children: item.children.map(toTreeItem) };
    }

    function getPickNodes(end: ConnectionEnd): PickNode[] {
        const flowEnds = getFlowEnds(end.resourceId);
        if (!flowEnds) return [];
        const api = end.apiId ? apiStore.getApi(end.apiId) : undefined;
        const receiverType = partService.getPart(flowEnds.targetInformationSection.resourceId)?.type;
        return pickingService.fromEntries(resourceStore.getLooseEntries(flowEnds.sourceInformationSection.resourceId, flowEnds.sourceInformationSection.dataSection), {
            isPresent: entry => (end as FlowEnd).flows.some(flow => flow.sourceInformationSection.entryId === entry.entryId),
            allows: end.apiId ? path => carries(api, path) : undefined,
            fieldsOnly: !!receiverType && receivesOnlyFields(receiverType),
            hint: entry => getEntryHint(flowEnds.sourceInformationSection.resourceId, flowEnds.sourceInformationSection.dataSection, entry)
        });
    }

    const texts = computed(() => {
        if (isIncoming.value) {
            const verb = isScript.value ? 'Reads from' : 'Receives from';
            return {
                title: verb,
                addPlaceholder: `+ ${verb}…`,
                emptyText: isScript.value ? 'Nothing read yet' : 'Nothing received yet',
                informationEmptyText: isScript.value ? 'Nothing read through this yet' : 'Nothing received through this yet',
                pickEmpty: 'This sends nothing this way',
                pickTitle: isScript.value ? 'What can be read' : 'What it sends'
            };
        }
        const verb = isScript.value ? 'Writes to' : 'Sends to';
        return {
            title: verb,
            addPlaceholder: `+ ${verb}…`,
            emptyText: isScript.value ? 'Nothing written yet' : 'Nothing sent yet',
            informationEmptyText: isScript.value ? 'Nothing written through this yet' : 'Nothing sent through this yet',
            pickEmpty: 'Nothing to send this way'
        };
    });

    // <-- Changes -->

    function toPart(partId: string) {
        return { id: partId, type: partService.getPart(partId)?.type as PartType };
    }

    function getConnectionsWith(otherId: string) {
        const [sourceResourceId, targetResourceId] = getEnds(otherId);
        return informationSourceService.getCarryingConnections(sourceResourceId, targetResourceId);
    }

    async function connect(otherEnd: ConnectionEndTarget) {
        const [sourceResourceId, targetResourceId] = getEnds(otherEnd.resourceId);

        if (!otherEnd.connectionKind) {
            if (partService.getContainerId(otherEnd.resourceId)) pending.value = [...pending.value, otherEnd];
            await connectionStore.connectParts(sourceResourceId, targetResourceId);
            return;
        }

        const method = otherEnd.connectionKind === 'api'
            ? { kind: 'api' as const, apiId: otherEnd.apiId! }
            : { kind: otherEnd.connectionKind as Exclude<ConnectionKind, 'api'> };
        const undecided = getConnectionsWith(otherEnd.resourceId).find(connection => !getConnectionKindRule(connection.kind).carriesInformation);
        if (undecided) {
            await connectionStore.updateConnection(undecided.id, method);
            return;
        }
        await connectionStore.createConnection({ ...method, sourceResource: toPart(sourceResourceId), targetResource: toPart(targetResourceId) } as ConnectionInput);
    }

    async function disconnect(otherId: string) {
        pending.value = pending.value.filter(otherEnd => partService.getContainerId(otherEnd.resourceId) !== otherId);
        await connectionStore.disconnect(...getEnds(otherId));
    }

    async function removeEnd(index: number) {
        const end = ends.value[index];
        if (!end) return;
        if (end.connectionId) {
            await connectionStore.removeOneConnection(end.connectionId);
            return;
        }
        pending.value = pending.value.filter(otherEnd => otherEnd.resourceId !== end.resourceId);
        await informationFlowStore.removeFlowsBetween(...getEnds(end.resourceId));
    }

    function getFlowEnds(otherId: string) {
        const [sourceResourceId, targetResourceId] = getEnds(otherId);
        const sourceType = partService.getPart(sourceResourceId)?.type;
        const targetType = partService.getPart(targetResourceId)?.type;
        const sourceDataSection = sourceType && getSendingDataSection(sourceType);
        const targetDataSection = targetType && getReceivingDataSection(targetType);
        if (!sourceDataSection || !targetDataSection) return undefined;
        return {
            sourceInformationSection: { resourceId: sourceResourceId, dataSection: sourceDataSection },
            targetInformationSection: { resourceId: targetResourceId, dataSection: targetDataSection }
        };
    }

    async function sendPicked(end: ConnectionEnd, picked: Picked[], pickedExtra: Picked[]) {
        const flowEnds = getFlowEnds(end.resourceId);
        if (!flowEnds) return false;
        const toPickedEntry = ({ kind, informationId, entryId }: PickNode) => ({ kind, informationId, entryId: entryId! });
        const outcome = await informationFlowStore.sendPicks({
            ...flowEnds,
            connectionId: end.connectionId ?? null,
            picks: [
                ...picked.map((pick): PickToSend => ({
                    type: 'send',
                    ...toPickedEntry(pick.node),
                    parentEntryId: pick.into?.entryId ? pickingService.getArrivalOf(pick.into.entryId, flowEnds.targetInformationSection, end.connectionId) : undefined,
                    leaveOut: pick.leaveOut.map(left => left.entryId!)
                })),
                ...pickedExtra.map(({ node }): PickToSend => {
                    const entry = resourceStore.getEntry(node.entryId);
                    return { type: (entry && getHowFromThere(end, entry)) ?? 'comesFrom', ...toPickedEntry(node) };
                })
            ]
        });
        return outcome === 'done';
    }

    // <-- What this resource already has that nothing brings, said to come from the other end -->

    function getBroughtFromThereGroup(end: ConnectionEnd): PickGroup | undefined {
        const flowEnds = isIncoming.value ? getFlowEnds(end.resourceId) : undefined;
        if (!flowEnds) return undefined;
        const { targetInformationSection } = flowEnds;
        const found = new Map<string, ReturnType<typeof getHowFromThere>>();
        const howFromThere = (entry: Entry) => {
            if (!found.has(entry.entryId)) found.set(entry.entryId, getArrivingFlows(entry).length ? undefined : getHowFromThere(end, entry));
            return found.get(entry.entryId);
        };
        const nodes = pickingService.fromEntries(resourceStore.getLooseEntries(targetInformationSection.resourceId, targetInformationSection.dataSection), {
            isPresent: () => false,
            allowsEntry: entry => !!howFromThere(entry),
            hint: entry => [
                entry.parentEntryId ? undefined : getEntryHint(targetInformationSection.resourceId, targetInformationSection.dataSection, entry),
                howFromThere(entry) && (howFromThere(entry) === 'linkAgain' ? 'link again' : 'comes from')
            ].filter(Boolean).join(', ') || undefined
        });
        return { title: 'Already here, nothing brings it yet', nodes };
    }

    function getHowFromThere(end: ConnectionEnd, entry: Entry): 'linkAgain' | 'comesFrom' | undefined {
        const flowEnds = getFlowEnds(end.resourceId);
        const found = flowEnds && flowRepairService.findFrom(flowEnds.targetInformationSection, entry, flowEnds.sourceInformationSection, end.connectionId ?? null);
        return found && (found.type === 'repair' ? 'linkAgain' : 'comesFrom');
    }

    function removeItem(item: TreeItem<string[]>) {
        informationFlowStore.removeFlows(item.data);
    }

    // <-- An unknown kind, filled in once it is known: the same connection, so what goes through it stays -->
    function getUnknownPickers(end: ConnectionEnd) {
        const partEnds = ends.value.filter(candidate => candidate.resourceId === end.resourceId && candidate.connectionId);
        return getPartSpec(end.resourceId, partEnds).pickers.map(picker => ({
            ...picker,
            options: picker.options.filter(option => option.otherEnd.connectionKind !== 'unknown')
        }));
    }

    function decideUnknown(connection: Connection, option: PartOption | undefined) {
        const kind = option?.otherEnd.connectionKind;
        if (!kind) return;
        connectionStore.updateConnection(connection.id, kind === 'api'
            ? { kind: 'api', apiId: option.otherEnd.apiId! }
            : { kind: kind as Exclude<ConnectionKind, 'api'> });
    }

    // <-- The description of a connection, changed in its part -->
    function changeDescription(connection: Connection, description: string) {
        if (description !== connection.description) connectionStore.updateConnection(connection.id, { description });
    }
</script>

<template>
    <ConnectedResourcesSection
        :title="texts.title"
        :add-placeholder="texts.addPlaceholder"
        :empty-text="texts.emptyText"
        :information-empty-text="texts.informationEmptyText"
        :ends="ends"
        :get-pick-nodes="getPickNodes"
        :pick-empty="texts.pickEmpty"
        :pick-title="texts.pickTitle"
        :get-extra-group="getBroughtFromThereGroup"
        :send-picked="sendPicked"
        :get-part-spec="getPartSpec"
        :exclude-resource-id="resourceId"
        @connect="connect"
        @disconnect="disconnect"
        @remove-end="removeEnd"
        @remove="(_, item) => removeItem(item)"
    >
        <template #part-settings="{ end }">
            <template v-if="connectionStore.getConnection(end.connectionId)">
                <div v-if="end.connectionKind === 'unknown'" class="method-setting">
                    <span>How</span>
                    <div class="unknown-pickers">
                        <Select
                            v-for="picker in getUnknownPickers(end)"
                            :key="picker.placeholder"
                            :model-value="undefined"
                            :options="picker.options"
                            option-label="label"
                            option-disabled="disabled"
                            :placeholder="picker.placeholder.replace('+ ', '')"
                            :filter="!!picker.filterPlaceholder"
                            :filter-placeholder="picker.filterPlaceholder"
                            :empty-message="picker.emptyMessage"
                            size="small"
                            class="detail-prime-select"
                            @change="event => decideUnknown(connectionStore.getConnection(end.connectionId)!, event.value)"
                        />
                    </div>
                </div>
                <label class="method-setting">
                    <span>Description</span>
                    <input
                        :value="connectionStore.getConnection(end.connectionId)!.description"
                        type="text"
                        class="detail-input"
                        placeholder="e.g. weekly export"
                        @change="changeDescription(connectionStore.getConnection(end.connectionId)!, ($event.target as HTMLInputElement).value)"
                    />
                </label>
            </template>
        </template>
    </ConnectedResourcesSection>
</template>

<style scoped>
.method-setting {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;

    color: #64748b;
    font-size: 11px;
}

.method-setting > span {
    flex: 0 0 70px;
}

.method-setting .detail-input {
    flex: 1;
    min-width: 0;
}

.unknown-pickers {
    display: flex;
    flex: 1;
    gap: 4px;
    min-width: 0;
}

.unknown-pickers :deep(.detail-prime-select.p-select) {
    flex: 1;
    min-width: 0;
    border-color: #fcd34d;
    background: #fffbeb;
}
</style>
