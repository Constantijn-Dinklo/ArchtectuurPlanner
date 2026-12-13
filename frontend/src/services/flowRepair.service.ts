import { useResourceStore } from "../stores/resources/resource.store";
import { useConnectionStore } from "../stores/connection.store";
import { useApiStore } from "../stores/api.store";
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
    type DataSection
} from "../types/resource.type";
import type { InformationKind } from "./dataSectionInformation.service";

// One place information without a flow can be linked from again: a data section that holds it and may send it here
export interface FlowRepair {
    key: string;
    label: string;
    source: { resourceId: string; dataSection: DataSection };
    connectionId: string | null;
}

// Information in a data section that no flow brings (it was removed further up the chain) can be linked again from
// where it could come from, without picking it again. The same three ways a flow can go:
// - inside the resource, from the data sections it receives from (an output from its input)
// - from its parent, from the data sections it receives from there (an endpoint from its application's output)
// - through a connection into it, from what the other end sends, when the connection lets it through (an api only
//   what it carries)
// Only places that hold the information now are offered. Nothing is linked by itself: people choose
export function useFlowRepairService() {
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();
    const apiStore = useApiStore();
    const informationObjectStore = useInformationObjectStore();
    const { getHolderIds } = usePartService();
    const { describeConnection } = useInformationSourceService();

    // A field also when it is inside an object there, since a single field can be sent out of an object
    function holds(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string) {
        const information = resourceStore.getDataSection(resourceId, dataSection);
        if (kind === 'object') return information.objectIds.includes(informationId);
        return information.fieldIds.includes(informationId) || information.objectIds.some(objectId =>
            informationObjectStore.getInformationObject(objectId)?.informationFieldIds.includes(informationId)
        );
    }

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

    function toRepair(source: FlowRepair['source'], connection?: Connection): FlowRepair {
        const route = connection ? ` (${describeConnection(connection)})` : '';
        return {
            key: `${source.resourceId}:${source.dataSection}:${connection?.id ?? ''}`,
            label: `${describeSection(source.resourceId, source.dataSection)}${route}`,
            source,
            connectionId: connection?.id ?? null
        };
    }

    // The resources a connection from this part reaches information from: the part itself when it holds information,
    // and what is inside it and connected through it (the tables of a database, the files of a file location)
    function getSendersThrough(partId: string) {
        const part = resourceStore.getResource(partId);
        if (!part) return [];
        const inside = resourceStore.getChildren(partId).filter(child => getChildRule(part.type, child.type)?.connectedThroughParent);
        return [...(isHolder(part.type) ? [part] : []), ...inside];
    }

    function getRepairs(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string): FlowRepair[] {
        const resource = resourceStore.getResource(resourceId);
        if (!resource) return [];
        const repairs: FlowRepair[] = [];

        for (const internalFlow of getInternalFlows(resource.type).filter(internalFlow => internalFlow.to === dataSection)) {
            if (holds(resourceId, internalFlow.from, kind, informationId)) repairs.push(toRepair({ resourceId, dataSection: internalFlow.from }));
        }

        const parent = resourceStore.getResource(resource.parentId);
        if (parent) {
            for (const parentSection of getParentDataSections(parent.type, resource.type, dataSection)) {
                if (holds(parent.id, parentSection, kind, informationId)) repairs.push(toRepair({ resourceId: parent.id, dataSection: parentSection }));
            }
        }

        if (getDataSectionRule(resource.type, dataSection).receives) {
            const connections = getHolderIds(resourceId).flatMap(holderId => connectionStore.getConnectionsInto(holderId));
            for (const connection of connections) {
                if (!connectionAllows(connection, kind, informationId)) continue;
                for (const sender of getSendersThrough(connection.source.id)) {
                    if (sender.id === resourceId) continue;
                    for (const senderSection of getSendingDataSections(sender.type)) {
                        if (holds(sender.id, senderSection, kind, informationId)) {
                            repairs.push(toRepair({ resourceId: sender.id, dataSection: senderSection }, connection));
                        }
                    }
                }
            }
        }

        return repairs;
    }

    // Links it again: the flow from there, through the connection when it comes from another resource
    function repair(resourceId: string, dataSection: DataSection, kind: InformationKind, informationId: string, chosen: FlowRepair) {
        const idKey = kind === 'field' ? 'informationFieldId' : 'informationObjectId';
        return resourceStore.addInformation(resourceId, dataSection, kind, {
            [idKey]: informationId,
            source: chosen.source,
            connectionId: chosen.connectionId
        });
    }

    return { getRepairs, repair };
}
