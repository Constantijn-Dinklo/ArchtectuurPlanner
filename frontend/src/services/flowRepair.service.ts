import { useResourceStore } from "../stores/resources/resource.store";
import { useConnectionStore } from "../stores/connection.store";
import { useApiStore } from "../stores/api.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { usePartService } from "./part.service";
import { useInformationSourceService } from "./informationSource.service";
import { getConnectionKindRule, type Connection } from "../types/connection.types";
import {
    findDataSection,
    getChildRule,
    getDataSectionRule,
    getInternalFlows,
    getParentDataSections,
    getSendingDataSections,
    isHolder,
    type DataSection,
    type Entry
} from "../types/resource.type";
import { useDataSectionInformationService, type InformationKind } from "./dataSectionInformation.service";

interface DataSectionRef {
    resourceId: string;
    dataSection: DataSection;
}

// One place information without a flow can be linked from again: a data section that holds it and may send it here
export interface FlowRepair {
    key: string;
    label: string;
    source: { resourceId: string; dataSection: DataSection; entryId: string };
    connectionId: string | null;
}

// Information in a data section that no flow brings (it was removed further up the chain) can be linked again from
// where it could come from, without picking it again. The same three ways a flow can go:
// - inside the resource, from the data sections it receives from (an output from its input)
// - from its parent, from the data sections it receives from there (an endpoint from its application's output)
// - through a connection into it, from what the other end sends, when the connection lets it through (an api only
//   what it carries)
// Only places that hold the information now, and do not send it here that way already, are offered. Nothing is linked by itself: people choose
export function useFlowRepairService() {
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();
    const apiStore = useApiStore();
    const informationFlowStore = useInformationFlowStore();
    const informationObjectStore = useInformationObjectStore();
    const { getHolderIds } = usePartService();
    const { describeConnection } = useInformationSourceService();
    const { getHoldingEntries, getEntryHint } = useDataSectionInformationService();

    // The same rule as the backend (getConnectionAllows): nothing through a connection that carries nothing, through an
    // api only what the api carries, otherwise anything
    function connectionAllows(connection: Connection, kind: InformationKind, informationId: string) {
        const rule = getConnectionKindRule(connection.kind);
        if (!rule.carriesInformation) return false;
        if (!rule.throughApiOfSource) return true;
        const api = 'apiId' in connection ? apiStore.getApi(connection.apiId) : undefined;
        if (!api) return false;
        const objectIds = api.informationObjectIds ?? [];
        if (kind === 'object') return objectIds.includes(informationId);
        return (api.informationFieldIds ?? []).includes(informationId) || objectIds.some(objectId =>
            informationObjectStore.getInformationObject(objectId)?.informationFieldIds.includes(informationId)
        );
    }

    function describeSection(resourceId: string, dataSection: DataSection) {
        const resource = resourceStore.getResource(resourceId);
        const label = resource ? findDataSection(resource.type, dataSection)?.label ?? dataSection : dataSection;
        return `${resource?.name ?? 'Unknown'} ${label.toLowerCase()}`;
    }

    // Whether the entry already sends the information to this data section this way: then it brings another entry there
    function alreadySends(entryId: string, target: DataSectionRef, informationId: string, connection?: Connection) {
        return informationFlowStore.getFlowsOutOfEntry(entryId).some(flow =>
            flow.informationId === informationId && flow.connectionId === (connection?.id ?? null) &&
            flow.target.resourceId === target.resourceId && flow.target.dataSection === target.dataSection
        );
    }

    // A repair per entry that has the information there: with several, the label says which one it is
    function toRepairs(resourceId: string, dataSection: DataSection, entry: Entry, target: DataSectionRef, connection?: Connection): FlowRepair[] {
        const route = connection ? ` (${describeConnection(connection)})` : '';
        const entries = getHoldingEntries(resourceId, dataSection, entry.kind, entry.informationId)
            .filter(({ entryId }) => !alreadySends(entryId, target, entry.informationId, connection));
        return entries.map(({ entryId }) => {
            const hint = getEntryHint(resourceId, dataSection, entry.kind, entry.informationId, entryId);
            return {
                key: `${entryId}:${connection?.id ?? ''}`,
                label: `${describeSection(resourceId, dataSection)}${hint ? `, ${hint}` : ''}${route}`,
                source: { resourceId, dataSection, entryId },
                connectionId: connection?.id ?? null
            };
        });
    }

    // The resources a connection from this part reaches information from: the part itself when it holds information,
    // and what is inside it and connected through it (the tables of a database, the files of a file location)
    function getSendersThrough(partId: string) {
        const part = resourceStore.getResource(partId);
        if (!part) return [];
        const inside = resourceStore.getChildren(partId).filter(child => getChildRule(part.type, child.type)?.connectedThroughParent);
        return [...(isHolder(part.type) ? [part] : []), ...inside];
    }

    function getRepairs(resourceId: string, dataSection: DataSection, entry: Entry): FlowRepair[] {
        const resource = resourceStore.getResource(resourceId);
        if (!resource) return [];
        const repairs: FlowRepair[] = [];
        const target = { resourceId, dataSection };

        for (const internalFlow of getInternalFlows(resource.type).filter(internalFlow => internalFlow.to === dataSection)) {
            repairs.push(...toRepairs(resourceId, internalFlow.from, entry, target));
        }

        const parent = resourceStore.getResource(resource.parentId);
        if (parent) {
            for (const parentSection of getParentDataSections(parent.type, resource.type, dataSection)) {
                repairs.push(...toRepairs(parent.id, parentSection, entry, target));
            }
        }

        if (getDataSectionRule(resource.type, dataSection).receives) {
            const connections = getHolderIds(resourceId).flatMap(holderId => connectionStore.getConnectionsInto(holderId));
            for (const connection of connections) {
                if (!connectionAllows(connection, entry.kind, entry.informationId)) continue;
                for (const sender of getSendersThrough(connection.source.id)) {
                    if (sender.id === resourceId) continue;
                    for (const senderSection of getSendingDataSections(sender.type)) {
                        repairs.push(...toRepairs(sender.id, senderSection, entry, target, connection));
                    }
                }
            }
        }

        return repairs;
    }

    // Links it again: the flow from there, through the connection when it comes from another resource
    function repair(resourceId: string, dataSection: DataSection, entry: Entry, chosen: FlowRepair) {
        const idKey = entry.kind === 'field' ? 'informationFieldId' : 'informationObjectId';
        return resourceStore.addInformation(resourceId, dataSection, entry.kind, {
            [idKey]: entry.informationId,
            entryId: entry.entryId,
            source: chosen.source,
            connectionId: chosen.connectionId
        });
    }

    return { getRepairs, repair };
}
