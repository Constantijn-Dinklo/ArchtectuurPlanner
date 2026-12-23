import { useResourceStore } from "../stores/resources/resource.store";
import { useConnectionStore } from "../stores/connection.store";
import { useApiStore } from "../stores/api.store";
import { useInformationFlowStore, type ChosenWay } from "../stores/information/informationFlow.store";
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
    type Entry
} from "../types/resource.type";
import { useDataSectionInformationService } from "./dataSectionInformation.service";

interface DataSectionRef {
    resourceId: string;
    dataSection: DataSection;
}

// Where an entry that nothing brings can come from, in two groups:
// - "Already has it": a data section that holds the information and may send it here. Picking one links it again: the
//   flow from the entry there (FlowRepair)
// - "Could send it": a data section that does not hold it yet, but could send it here. Picking one says it comes from
//   there: it gets the same information, with a flow from there into the entry ("comes from", FlowSender). Through a
//   connection of which the way is not chosen yet, the option also chooses the way: an api of the sender, or unknown
export interface FlowRepair {
    key: string;
    label: string;
    source: { resourceId: string; dataSection: DataSection; entryId: string };
    connectionId: string | null;
}

export interface FlowSender {
    key: string;
    label: string;
    source: DataSectionRef;
    connectionId: string | null;
    way?: ChosenWay;
}

// One of either, for one place
export type FromThere = (FlowRepair & { type: 'repair' }) | (FlowSender & { type: 'sender' });

export interface WhereFrom {
    repairs: FlowRepair[];
    senders: FlowSender[];
}

// A data section information could come from, and the connection it would go through from another resource
// way: the way an undecided connection would get when it is picked
interface Place extends DataSectionRef {
    connection?: Connection;
    way?: ChosenWay;
}

// What tells one way apart: the api it goes through, otherwise its kind
function getWayKey(way: ChosenWay | Connection) {
    return way.kind === 'api' ? way.apiId : way.kind;
}

// The places are found the same three ways a flow can go:
// - inside the resource, from the data sections it receives from (an output from its input)
// - from its parent, from the data sections it receives from there (an endpoint from its application's output)
// - through a connection into it, from what the other end sends, when the connection carries information (through
//   an api, what it does not carry yet is added to it when one is picked)
// Only resources that are connected already are offered. Nothing is linked by itself: people choose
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

    // How it gets here from there, e.g. "via API /orders", "unknown way". chosen: the way an undecided connection gets
    function describeWay(connection: Connection, chosen: ChosenWay | undefined) {
        const ways: Record<ConnectionKind, string> = {
            api: 'apiId' in connection ? describeApi(connection.apiId) : 'via API',
            database: 'via the database',
            file: 'via a file',
            manual: 'by hand',
            unknown: 'unknown way',
            undecided: 'way not chosen yet'
        };
        const way = chosen?.kind === 'api' ? describeApi(chosen.apiId) : ways[chosen?.kind ?? connection.kind];
        return connection.description ? `${way}: ${connection.description}` : way;
    }

    // The data section, which entry there when it has more than one, and the way from there, e.g.
    // "App A output (unknown way)"
    function describePlace({ resourceId, dataSection, connection, way: chosen }: Place, hint?: string) {
        const way = connection ? ` (${describeWay(connection, chosen)})` : '';
        return `${describeSection(resourceId, dataSection)}${hint ? `, ${hint}` : ''}${way}`;
    }

    // Whether the entry already sends the information to this data section this way: then it brings another entry there
    function alreadySends(entryId: string, target: DataSectionRef, connection?: Connection) {
        return informationFlowStore.getFlowsOutOfEntry(entryId).some(flow =>
            flow.connectionId === (connection?.id ?? null) &&
            flow.target.resourceId === target.resourceId && flow.target.dataSection === target.dataSection
        );
    }

    // A repair per entry that has the information there: with several, the label says which one it is. Through a
    // connection that carries information; through an api also what it does not carry yet: linking it adds it to the api
    function toRepairs(place: Place, entry: Entry, target: DataSectionRef): FlowRepair[] {
        const { resourceId, dataSection, connection } = place;
        const entries = getHoldingEntries(resourceId, dataSection, entry.informationId)
            .filter(({ entryId }) => !alreadySends(entryId, target, connection))
            .filter(() => !connection || getConnectionKindRule(connection.kind).carriesInformation);
        return entries.map((holding) => ({
            key: `${holding.entryId}:${connection?.id ?? ''}`,
            label: describePlace(place, getEntryHint(resourceId, dataSection, holding)),
            source: { resourceId, dataSection, entryId: holding.entryId },
            connectionId: connection?.id ?? null
        }));
    }

    // A place that does not have the information yet could send it. Through an api it does not matter what the api
    // carries yet: what is copied is added to it. Through a connection that carries nothing yet (undecided), one option
    // per api of the sender and always one for an unknown way: picking it chooses the way first. A way another connection
    // between the two already goes is offered with that connection instead. An object goes with
    // everything in it, so not to a place that only holds fields. A part of an object that already comes from there
    // goes in that object there
    function toSenders(place: Place, entry: Entry): FlowSender[] {
        const { resourceId, dataSection, connection } = place;
        if (getHoldingEntries(resourceId, dataSection, entry.informationId).length) return [];
        const sender = resourceStore.getResource(resourceId);
        if (entry.kind === 'object' && (!sender || isOnlyFields(sender.type, dataSection))) return [];
        const toSender = (way?: ChosenWay): FlowSender => ({
            key: `${resourceId}:${dataSection}:${connection?.id ?? ''}:${way ? getWayKey(way) : ''}`,
            label: describePlace({ ...place, way }),
            source: { resourceId, dataSection },
            connectionId: connection?.id ?? null,
            way
        });
        if (!connection || getConnectionKindRule(connection.kind).carriesInformation) return [toSender()];
        const apiWays = apiStore.getOwnerApis(connection.source.id).map((api): ChosenWay => ({ kind: 'api', apiId: api.id }));
        const taken = connectionStore.getConnectionsBetween(connection.source.id, connection.target.id).map(getWayKey);
        return [...apiWays, { kind: 'unknown' as const }].filter(way => !taken.includes(getWayKey(way))).map(toSender);
    }

    // The resources a connection from this part reaches information from: the part itself when it holds information,
    // and what is inside it and connected through it (the tables of a database, the files of a file location)
    function getSendersThrough(partId: string) {
        const part = resourceStore.getResource(partId);
        if (!part) return [];
        const inside = resourceStore.getChildren(partId).filter(child => getChildRule(part.type, child.type)?.connectedThroughParent);
        return [...(isHolder(part.type) ? [part] : []), ...inside];
    }

    // The data sections information could come from into this one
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
                for (const sender of getSendersThrough(connection.source.id)) {
                    if (sender.id === resourceId) continue;
                    places.push(...getSendingDataSections(sender.type).map(senderSection => ({ resourceId: sender.id, dataSection: senderSection, connection })));
                }
            }
        }
        return places;
    }

    // Both groups for an entry that nothing brings
    function getWhereFrom(resourceId: string, dataSection: DataSection, entry: Entry): WhereFrom {
        const places = getPlaces(resourceId, dataSection);
        const target = { resourceId, dataSection };
        return {
            repairs: places.flatMap(place => toRepairs(place, entry, target)),
            senders: places.flatMap(place => toSenders(place, entry))
        };
    }

    // Where an entry that nothing brings comes from out of one data section through one connection (Receives from):
    // linked again when it is there already (the first entry that has it, when there are more), otherwise it comes
    // from there. Without a connection, through the one that reaches it without a way to choose: a table or file through
    // the connection of its database or file location
    function findFrom(target: DataSectionRef, entry: Entry, source: DataSectionRef, connectionId: string | null): FromThere | undefined {
        const places = getPlaces(target.resourceId, target.dataSection).filter(place =>
            place.resourceId === source.resourceId && place.dataSection === source.dataSection &&
            (connectionId ? place.connection?.id === connectionId : true)
        );
        const repair = places.flatMap(place => toRepairs(place, entry, target))[0];
        if (repair) return { type: 'repair', ...repair };
        const sender = places.flatMap(place => toSenders(place, entry)).find(sender => connectionId || !sender.way);
        return sender && { type: 'sender', ...sender };
    }

    // Links it again or says it comes from there, whichever was found
    function takeFrom(resourceId: string, dataSection: DataSection, entry: Entry, chosen: FromThere) {
        return chosen.type === 'repair' ? repair(resourceId, dataSection, entry, chosen) : comeFrom(resourceId, dataSection, entry, chosen);
    }

    // Links it again: the flow from there, through the connection when it comes from another resource
    async function repair(resourceId: string, dataSection: DataSection, entry: Entry, chosen: FlowRepair) {
        const idKey = entry.kind === 'field' ? 'informationFieldId' : 'informationObjectId';
        await resourceStore.addInformation(resourceId, dataSection, entry.kind, {
            [idKey]: entry.informationId,
            entryId: entry.entryId,
            source: chosen.source,
            connectionId: chosen.connectionId
        });
        // Through an api, what it did not carry yet is added to it
        await apiStore.fetchApis();
    }

    // It comes from there: the place gets the same information, with a flow from there into the entry
    function comeFrom(resourceId: string, dataSection: DataSection, entry: Entry, chosen: FlowSender) {
        return informationFlowStore.comeFrom({
            target: { resourceId, dataSection, entryId: entry.entryId },
            source: chosen.source,
            connectionId: chosen.connectionId,
            way: chosen.way
        });
    }

    return { getWhereFrom, findFrom, repair, comeFrom, takeFrom };
}
