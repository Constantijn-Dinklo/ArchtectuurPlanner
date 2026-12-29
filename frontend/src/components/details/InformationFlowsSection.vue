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

    // What an application or script receives from other parts (incoming) or sends to them (outgoing). For a script it
    // is called Reads from and Writes to, but it works the same. The rows are the parts it is connected to, with the
    // information of the flows between them, so the 'Sends to' of one and the 'Receives from' of the other agree.
    // - an application, external element or script has a part per connection: how the information gets there (an api
    //   of the sender, by hand, ...), with what goes through it. Picking it connects the two without a way yet (an
    //   undecided connection, a dashed line), which is not shown as a part: like a database without a table chosen
    // - a database is connected per table, through its database connection
    // - a file location per file, through a file connection
    // - a table or file that is picked but has no information yet is only kept while the panel shows this resource
    const props = defineProps<{
        resourceId: string;
        direction: 'incoming' | 'outgoing';
    }>();

    interface FlowEnd extends ConnectionEnd {
        // Every flow on this end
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

    // [source, target] between this resource and the other one
    function getEnds(otherId: string): [string, string] {
        return isIncoming.value ? [otherId, props.resourceId] : [props.resourceId, otherId];
    }

    // The other end, when the connection or flow goes from source to target in this direction
    function getOtherId(sourceId: string, targetId: string) {
        if (sourceId === targetId) return undefined;
        if (isIncoming.value) return targetId === props.resourceId ? sourceId : undefined;
        return sourceId === props.resourceId ? targetId : undefined;
    }

    // Applications, external elements and scripts are connected per connection
    function isPerConnection(partId: string) {
        const type = partService.getPart(partId)?.type;
        return type === 'application' || type === 'external' || type === 'script';
    }

    const isScript = computed(() => partService.getPart(props.resourceId)?.type === 'script');

    // Tables and files picked without information yet
    const pending = ref<ConnectionEndTarget[]>([]);
    watch(() => props.resourceId, () => { pending.value = []; });

    const ends = computed<FlowEnd[]>(() => {
        const byKey = new Map<string, FlowEnd>();

        function getEnd(target: ConnectionEndTarget) {
            const key = `${target.resourceId}:${target.connectionId ?? ''}`;
            const end: FlowEnd = byKey.get(key) ?? {
                ...target,
                key,
                items: [],
                flows: []
            };
            byKey.set(key, end);
            return end;
        }

        // The end of a connection: its own part for an application or external element, otherwise the resource. A
        // connection that carries nothing yet (undecided) only shows the resource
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
            const otherId = getOtherId(flow.source.resourceId, flow.target.resourceId);
            if (!otherId) return;
            getConnectionEnd(otherId, connectionStore.getConnection(flow.connectionId)).flows.push(flow);
        }

        // The connections first, so they keep their order when information is added
        for (const connection of connectionStore.connections) {
            const otherId = getOtherId(connection.source.id, connection.target.id);
            if (otherId) getConnectionEnd(otherId, connection);
        }
        informationFlowStore.flows.forEach(addFlow);

        pending.value.forEach(getEnd);

        for (const end of byKey.values()) end.items = getFlowItems(end.flows).map(toTreeItem);
        return [...byKey.values()];
    });

    // An application or external element has the ways information goes as its parts, through an api of the sender
    function getPartSpec(otherId: string, partEnds: ConnectionEnd[]) {
        const [sourceId, targetId] = getEnds(otherId);
        return connectionParts.forResource(otherId, partEnds, () => connectionParts.connectionTypes(otherId, sourceId, targetId, partEnds));
    }

    // <-- What can go on an end -->

    // What goes through an end as a tree, with the flows of each as data
    function toTreeItem(item: FlowItem): TreeItem<string[]> {
        return { key: item.key, kind: item.kind, label: item.label, data: item.flowIds, children: item.children.map(toTreeItem) };
    }

    // What can go on an end: what the sender has in the data section it sends from, through an api only what the api
    // carries. What already goes on this end is there; a table only takes fields
    function getPickNodes(end: ConnectionEnd): PickNode[] {
        const flowEnds = getFlowEnds(end.resourceId);
        if (!flowEnds) return [];
        const api = end.apiId ? apiStore.getApi(end.apiId) : undefined;
        const receiverType = partService.getPart(flowEnds.target.resourceId)?.type;
        return pickingService.fromEntries(resourceStore.getLooseEntries(flowEnds.source.resourceId, flowEnds.source.dataSection), {
            isPresent: entry => (end as FlowEnd).flows.some(flow => flow.source.entryId === entry.entryId),
            allows: end.apiId ? path => carries(api, path) : undefined,
            fieldsOnly: !!receiverType && receivesOnlyFields(receiverType),
            hint: entry => getEntryHint(flowEnds.source.resourceId, flowEnds.source.dataSection, entry)
        });
    }

    // A script reads and writes, an application receives and sends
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

    // The connections between this resource and the other one, in this direction
    function getConnectionsWith(otherId: string) {
        const [sourceId, targetId] = getEnds(otherId);
        return informationSourceService.getCarryingConnections(sourceId, targetId);
    }

    // Picking a resource connects the two with the kind that fits them: undecided between applications and external
    // elements, otherwise the database or file connection. The first way chosen fills in the undecided connection,
    // every next way is a connection of its own
    async function connect(target: ConnectionEndTarget) {
        const [sourceId, targetId] = getEnds(target.resourceId);

        if (!target.connectionKind) {
            if (partService.getContainerId(target.resourceId)) pending.value = [...pending.value, target];
            await connectionStore.connectParts(sourceId, targetId);
            return;
        }

        const method = target.connectionKind === 'api'
            ? { kind: 'api' as const, apiId: target.apiId! }
            : { kind: target.connectionKind as Exclude<ConnectionKind, 'api'> };
        const undecided = getConnectionsWith(target.resourceId).find(connection => !getConnectionKindRule(connection.kind).carriesInformation);
        if (undecided) {
            await connectionStore.updateConnection(undecided.id, method);
            return;
        }
        await connectionStore.createConnection({ ...method, source: toPart(sourceId), target: toPart(targetId) } as ConnectionInput);
    }

    // The connections with the other resource in this direction go, with everything that goes through them
    async function disconnect(otherId: string) {
        pending.value = pending.value.filter(target => partService.getContainerId(target.resourceId) !== otherId);
        await connectionStore.disconnect(...getEnds(otherId));
    }

    // A connection, with what goes through it, or a table of a database or file of a file location. Like a database
    // without tables, the two stay connected without a way chosen when the last way goes: the resource itself is
    // removed with its own row
    async function removeEnd(index: number) {
        const end = ends.value[index];
        if (!end) return;
        if (end.connectionId) {
            await connectionStore.removeWay(end.connectionId);
            return;
        }
        pending.value = pending.value.filter(target => target.resourceId !== end.resourceId);
        await informationFlowStore.removeFlowsBetween(...getEnds(end.resourceId));
    }

    // The data sections the information goes between, from the type table: out of the data section of the sender that
    // sends (the output of an application) into the data section of the receiver that receives (its input)
    function getFlowEnds(otherId: string) {
        const [sourceId, targetId] = getEnds(otherId);
        const sourceType = partService.getPart(sourceId)?.type;
        const targetType = partService.getPart(targetId)?.type;
        const sourceDataSection = sourceType && getSendingDataSection(sourceType);
        const targetDataSection = targetType && getReceivingDataSection(targetType);
        if (!sourceDataSection || !targetDataSection) return undefined;
        return {
            source: { resourceId: sourceId, dataSection: sourceDataSection },
            target: { resourceId: targetId, dataSection: targetDataSection }
        };
    }

    // Only existing information is received or sent: new information is made in the inputs or outputs. What goes in an
    // object that already goes this way arrives in it there. All of it is one action. Returns whether it was saved.
    // What is already here (pickedExtra) still goes on its own afterwards, one by one, and how that ends does not count yet
    async function sendPicked(end: ConnectionEnd, picked: Picked[], pickedExtra: Picked[]) {
        const flowEnds = getFlowEnds(end.resourceId);
        if (!flowEnds) return false;
        if (picked.length) {
            const outcome = await informationFlowStore.sendPicks({
                ...flowEnds,
                connectionId: end.connectionId ?? null,
                picks: picked.map((pick): PickToSend => ({
                    type: 'send',
                    kind: pick.node.kind,
                    informationId: pick.node.informationId,
                    // Out of a data section, so it always has its entry (fromEntries)
                    entryId: pick.node.entryId!,
                    parentEntryId: pick.into?.entryId ? pickingService.getArrivalOf(pick.into.entryId, flowEnds.target, end.connectionId) : undefined,
                    leaveOut: pick.leaveOut.map(left => left.entryId!)
                }))
            });
            if (outcome !== 'done') return false;
        }
        await addFromThere(end, pickedExtra);
        return true;
    }

    // <-- What this resource already has that nothing brings, said to come from the other end -->

    // Only in Receives from: the entries here that nothing brings and that the other end could bring this way, in the
    // objects they are in. When the other end has the information already, it is linked again ("link again" in the
    // hint); otherwise the other end gets it ("comes from"). An object that something brings is only shown for what is
    // in it
    function getBroughtFromThereGroup(end: ConnectionEnd): PickGroup | undefined {
        const flowEnds = isIncoming.value ? getFlowEnds(end.resourceId) : undefined;
        if (!flowEnds) return undefined;
        const { target } = flowEnds;
        // Looked up once per entry: the check and the hint both need it
        const found = new Map<string, ReturnType<typeof getFromThere>>();
        const fromThere = (entry: Entry) => {
            if (!found.has(entry.entryId)) found.set(entry.entryId, getArrivingFlows(entry).length ? undefined : getFromThere(end, entry));
            return found.get(entry.entryId);
        };
        const nodes = pickingService.fromEntries(resourceStore.getLooseEntries(target.resourceId, target.dataSection), {
            isPresent: () => false,
            allowsEntry: entry => !!fromThere(entry),
            // In an object, the object already says which one it is
            hint: entry => [
                entry.parentEntryId ? undefined : getEntryHint(target.resourceId, target.dataSection, entry),
                fromThere(entry)?.type === 'repair' ? 'link again' : undefined
            ].filter(Boolean).join(', ') || undefined
        });
        return { title: 'Already here, nothing brings it yet', nodes };
    }

    // How an entry here gets brought from the data section the other end sends from, through this end's connection
    function getFromThere(end: ConnectionEnd, entry: Entry) {
        const flowEnds = getFlowEnds(end.resourceId);
        return flowEnds && flowRepairService.findFrom(flowEnds.target, entry, flowEnds.source, end.connectionId ?? null);
    }

    // Each picked one is brought from the other end: linked again, or it comes from there
    async function addFromThere(end: ConnectionEnd, picked: Picked[]) {
        const target = getFlowEnds(end.resourceId)?.target;
        if (!target) return;
        for (const { node } of picked) {
            const entry = resourceStore.getEntry(node.entryId);
            const chosen = entry && getFromThere(end, entry);
            if (entry && chosen) await flowRepairService.takeFrom(target.resourceId, target.dataSection, entry, chosen);
        }
    }

    // What no longer goes: its flows, with what went along in an object
    function removeItem(item: TreeItem<string[]>) {
        informationFlowStore.removeFlows(item.data);
    }

    // <-- An unknown way, filled in once it is known: the same connection, so what goes through it stays -->
    // The same two dropdowns as for a new way: an api of the sender, or another way that is known
    function getUnknownPickers(end: ConnectionEnd) {
        const partEnds = ends.value.filter(candidate => candidate.resourceId === end.resourceId && candidate.connectionId);
        return getPartSpec(end.resourceId, partEnds).pickers.map(picker => ({
            ...picker,
            options: picker.options.filter(option => option.target.connectionKind !== 'unknown')
        }));
    }

    function decideUnknown(connection: Connection, option: PartOption | undefined) {
        const kind = option?.target.connectionKind;
        if (!kind) return;
        connectionStore.updateConnection(connection.id, kind === 'api'
            ? { kind: 'api', apiId: option.target.apiId! }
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
            <!-- How it goes is the part itself: another way is a connection of its own. Only an unknown way can still be
                 filled in, once someone finds out how it goes -->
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

/* Nobody knows yet how it gets there: an api or another way, side by side */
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
