import { useResourceStore } from "../stores/resources/resource.store";
import { useConnectionStore } from "../stores/connection.store";
import { useApiStore } from "../stores/api.store";
import { useInformationFlowStore, type ChosenKind } from "../stores/information/informationFlow.store";
import { usePartService } from "./part.service";
import { getConnectionKindRule, type Connection, type ConnectionKind } from "../types/connection.types";
import {
    findDataSection,
    getChildRule,
    getDataSectionRule,
    getInternalFlows,
    getParentDataSections,
    getSendingDataSections,
    isHolder,
    isOnlyFields,
    type DataSection,
    type DataSectionRef,
    type Entry
} from "../types/resource.type";
import { useDataSectionInformationService } from "./dataSectionInformation.service";

// Link again: the place has the information already
export interface FlowRepair {
    key: string;
    label: string;
    sourceInformationSection: DataSectionRef & { entryId: string };
    connectionId: string | null;
}

// Comes from: the place does not have the information yet
export interface FlowSender {
    key: string;
    label: string;
    sourceInformationSection: DataSectionRef;
    connectionId: string | null;
    chosenKind?: ChosenKind;
}

export type FromThere = (FlowRepair & { type: 'repair' }) | (FlowSender & { type: 'sender' });

export interface WhereFrom {
    repairs: FlowRepair[];
    senders: FlowSender[];
}

interface Place extends DataSectionRef {
    connection?: Connection;
    // The kind an undecided connection gets when this is picked
    chosenKind?: ChosenKind;
}

function getKindKey(chosen: ChosenKind | Connection) {
    return chosen.kind === 'api' ? chosen.apiId : chosen.kind;
}

export function useFlowRepairService() {
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();
    const apiStore = useApiStore();
    const informationFlowStore = useInformationFlowStore();
    const { getHolderIds } = usePartService();
    const { getHoldingEntries, getEntryHint } = useDataSectionInformationService();

    function describeSection(resourceId: string, dataSection: DataSection) {
        const resource = resourceStore.getResource(resourceId);
        const label = resource ? findDataSection(resource.type, dataSection)?.label ?? dataSection : dataSection;
        return `${resource?.name ?? 'Unknown'} ${label.toLowerCase()}`;
    }

    function describeApi(apiId: string) {
        return `via API ${apiStore.getApi(apiId)?.url ?? ''}`.trim();
    }

    function describeKind(connection: Connection, chosenKind: ChosenKind | undefined) {
        const descriptions: Record<ConnectionKind, string> = {
            api: 'apiId' in connection ? describeApi(connection.apiId) : 'via API',
            database: 'via the database',
            file: 'via a file',
            manual: 'by hand',
            unknown: 'not known how',
            undecided: 'not chosen yet'
        };
        const kind = chosenKind?.kind === 'api' ? describeApi(chosenKind.apiId) : descriptions[chosenKind?.kind ?? connection.kind];
        return connection.description ? `${kind}: ${connection.description}` : kind;
    }

    function describePlace({ resourceId, dataSection, connection, chosenKind }: Place, hint?: string) {
        const kind = connection ? ` (${describeKind(connection, chosenKind)})` : '';
        return `${describeSection(resourceId, dataSection)}${hint ? `, ${hint}` : ''}${kind}`;
    }

    function alreadySends(entryId: string, targetInformationSection: DataSectionRef, connection?: Connection) {
        return informationFlowStore.getFlowsOutOfEntry(entryId).some(flow =>
            flow.connectionId === (connection?.id ?? null) &&
            flow.targetInformationSection.resourceId === targetInformationSection.resourceId && flow.targetInformationSection.dataSection === targetInformationSection.dataSection
        );
    }

    function toRepairs(place: Place, entry: Entry, targetInformationSection: DataSectionRef): FlowRepair[] {
        const { resourceId, dataSection, connection } = place;
        const entries = getHoldingEntries(resourceId, dataSection, entry.informationId)
            .filter(({ entryId }) => !alreadySends(entryId, targetInformationSection, connection))
            .filter(() => !connection || getConnectionKindRule(connection.kind).carriesInformation);
        return entries.map((holding) => ({
            key: `${holding.entryId}:${connection?.id ?? ''}`,
            label: describePlace(place, getEntryHint(resourceId, dataSection, holding)),
            sourceInformationSection: { resourceId, dataSection, entryId: holding.entryId },
            connectionId: connection?.id ?? null
        }));
    }

    function toSenders(place: Place, entry: Entry): FlowSender[] {
        const { resourceId, dataSection, connection } = place;
        if (getHoldingEntries(resourceId, dataSection, entry.informationId).length) return [];
        const sender = resourceStore.getResource(resourceId);
        if (entry.kind === 'object' && (!sender || isOnlyFields(sender.type, dataSection))) return [];
        const toSender = (chosenKind?: ChosenKind): FlowSender => ({
            key: `${resourceId}:${dataSection}:${connection?.id ?? ''}:${chosenKind ? getKindKey(chosenKind) : ''}`,
            label: describePlace({ ...place, chosenKind }),
            sourceInformationSection: { resourceId, dataSection },
            connectionId: connection?.id ?? null,
            chosenKind
        });
        if (!connection || getConnectionKindRule(connection.kind).carriesInformation) return [toSender()];
        const apiKinds = apiStore.getOwnerApis(connection.sourceResource.id).map((api): ChosenKind => ({ kind: 'api', apiId: api.id }));
        const taken = connectionStore.getConnectionsBetween(connection.sourceResource.id, connection.targetResource.id).map(getKindKey);
        return [...apiKinds, { kind: 'unknown' as const }].filter(chosenKind => !taken.includes(getKindKey(chosenKind))).map(toSender);
    }

    function getSendersThrough(partId: string) {
        const part = resourceStore.getResource(partId);
        if (!part) return [];
        const inside = resourceStore.getChildren(partId).filter(child => getChildRule(part.type, child.type)?.connectedThroughParent);
        return [...(isHolder(part.type) ? [part] : []), ...inside];
    }

    function getPlaces(resourceId: string, dataSection: DataSection): Place[] {
        const resource = resourceStore.getResource(resourceId);
        if (!resource) return [];
        const places: Place[] = getInternalFlows(resource.type)
            .filter(internalFlow => internalFlow.to === dataSection)
            .map(internalFlow => ({ resourceId, dataSection: internalFlow.from }));

        const parent = resourceStore.getResource(resource.parentId);
        if (parent) {
            places.push(...getParentDataSections(parent.type, resource.type, dataSection).map(parentSection => ({ resourceId: parent.id, dataSection: parentSection })));
        }

        if (getDataSectionRule(resource.type, dataSection).receives) {
            const connections = getHolderIds(resourceId).flatMap(holderId => connectionStore.getConnectionsInto(holderId));
            for (const connection of connections) {
                for (const sender of getSendersThrough(connection.sourceResource.id)) {
                    if (sender.id === resourceId) continue;
                    places.push(...getSendingDataSections(sender.type).map(senderSection => ({ resourceId: sender.id, dataSection: senderSection, connection })));
                }
            }
        }
        return places;
    }

    function getWhereFrom(resourceId: string, dataSection: DataSection, entry: Entry): WhereFrom {
        const places = getPlaces(resourceId, dataSection);
        const targetInformationSection = { resourceId, dataSection };
        return {
            repairs: places.flatMap(place => toRepairs(place, entry, targetInformationSection)),
            senders: places.flatMap(place => toSenders(place, entry))
        };
    }

    function findFrom(targetInformationSection: DataSectionRef, entry: Entry, sourceInformationSection: DataSectionRef, connectionId: string | null): FromThere | undefined {
        const places = getPlaces(targetInformationSection.resourceId, targetInformationSection.dataSection).filter(place =>
            place.resourceId === sourceInformationSection.resourceId && place.dataSection === sourceInformationSection.dataSection &&
            (connectionId ? place.connection?.id === connectionId : true)
        );
        const repair = places.flatMap(place => toRepairs(place, entry, targetInformationSection))[0];
        if (repair) return { type: 'repair', ...repair };
        const sender = places.flatMap(place => toSenders(place, entry)).find(sender => connectionId || !sender.chosenKind);
        return sender && { type: 'sender', ...sender };
    }

    async function repair(resourceId: string, dataSection: DataSection, entry: Entry, chosen: FlowRepair) {
        const idKey = entry.kind === 'field' ? 'informationFieldId' : 'informationObjectId';
        await resourceStore.addInformation(resourceId, dataSection, entry.kind, {
            [idKey]: entry.informationId,
            entryId: entry.entryId,
            sourceInformationSection: chosen.sourceInformationSection,
            connectionId: chosen.connectionId
        });
        await apiStore.fetchApis();
    }

    function comeFrom(resourceId: string, dataSection: DataSection, entry: Entry, chosen: FlowSender) {
        return informationFlowStore.comeFrom({
            targetInformationSection: { resourceId, dataSection, entryId: entry.entryId },
            sourceInformationSection: chosen.sourceInformationSection,
            connectionId: chosen.connectionId,
            chosenKind: chosen.chosenKind
        });
    }

    return { getWhereFrom, findFrom, repair, comeFrom };
}
