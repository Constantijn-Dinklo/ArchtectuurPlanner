import { useConnectionStore } from "../stores/connection.store";
import { useResourceStore } from "../stores/resources/resource.store";
import type { PartType } from "../types/connection.types";
import type { AccessibleInformationField } from "../types/informationField.type";
import type { AccessibleInformationObject } from "../types/informationObject.type";
import { getChildRule, getChildRules, getDataSectionNames, getSendingDataSections, receivesOnlyFields, type Resource } from "../types/resource.type";

// What a resource can pass on, and what it can receive from the resources connected to it, worked out from the type
// table: a resource sends what is in its sending data sections (the output of an application or script, what an external
// element provides, what a table or file contains). A database or file location holds no information itself: it
// sends what the tables or files reached through it contain
export function useResourceInformationService() {
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();

    // The children reached through the resource from outside it: the tables of a database, the files of a file location
    function getReachedThrough(resource: Resource) {
        return resourceStore.getChildren(resource.id).filter(child => getChildRule(resource.type, child.type)?.connectedThroughParent);
    }

    // The resource and the children reached through it, as far as they send information
    function getSendingHolders(resourceId: string): Resource[] {
        const resource = resourceStore.getResource(resourceId);
        if (!resource) return [];
        return [resource, ...getReachedThrough(resource)].filter(holder => getSendingDataSections(holder.type).length > 0);
    }

    // Whether what is written to the resource is stored as fields only: a table, or a database through its tables.
    // It then also receives the fields inside the objects that are sent to it
    function storesOnlyFields(resource: Resource | undefined) {
        if (!resource) return false;
        if (receivesOnlyFields(resource.type)) return true;
        return getChildRules(resource.type)
            .some(([childType, rule]) => rule.connectedThroughParent && receivesOnlyFields(childType));
    }

    // expandObjects: also the fields inside the objects it sends, with the names of those objects
    function getSentFields(resourceId: string, expandObjects = false): AccessibleInformationField[] {
        const fields = new Map<string, AccessibleInformationField>();
        for (const holder of getSendingHolders(resourceId)) {
            const from = { accessibleFromId: holder.id, accessibleFromType: holder.type as PartType };
            for (const dataSection of getSendingDataSections(holder.type)) {
                for (const field of resourceStore.getDataSectionFields(holder, dataSection)) {
                    if (!fields.has(field.id)) fields.set(field.id, { ...field, ...from });
                }
                if (!expandObjects) continue;
                for (const informationObject of resourceStore.getDataSectionObjects(holder, dataSection)) {
                    for (const field of informationObject.informationFields) {
                        const sent = fields.get(field.id) ?? { ...field, ...from };
                        sent.objectNames = [...(sent.objectNames ?? []), informationObject.objectName];
                        fields.set(field.id, sent);
                    }
                }
            }
        }
        return [...fields.values()];
    }

    function getSentObjects(resourceId: string): AccessibleInformationObject[] {
        const objects = new Map<string, AccessibleInformationObject>();
        for (const holder of getSendingHolders(resourceId)) {
            for (const dataSection of getSendingDataSections(holder.type)) {
                for (const informationObject of resourceStore.getDataSectionObjects(holder, dataSection)) {
                    if (!objects.has(informationObject.id)) {
                        objects.set(informationObject.id, { ...informationObject, accessibleFromId: holder.id, accessibleFromType: holder.type as PartType });
                    }
                }
            }
        }
        return [...objects.values()];
    }

    // The sources of the connections to the resource
    function getUpstreamResourceIds(resourceId: string) {
        return [...new Set(connectionStore.getConnectionsInto(resourceId).map(connection => connection.source.id))];
    }

    // What the resources connected to this one send it
    // TODO: look at which information is actually sent THROUGH the connection, not just what the sender has
    function getAccessibleInformationFields(resourceId: string): AccessibleInformationField[] {
        const expandObjects = storesOnlyFields(resourceStore.getResource(resourceId));
        return getUpstreamResourceIds(resourceId).flatMap(upstreamId => getSentFields(upstreamId, expandObjects));
    }

    function getAccessibleInformationObjects(resourceId: string): AccessibleInformationObject[] {
        return getUpstreamResourceIds(resourceId).flatMap(upstreamId => getSentObjects(upstreamId));
    }

    // Everything the resource holds, in all its data sections and in those of the resources inside it (the scripts of an
    // application, the tables of a database, the files of a file location)
    function getHeldInformation(resourceId: string) {
        const fieldIds = new Set<string>();
        const objectIds = new Set<string>();
        const visit = (resource: Resource) => {
            for (const dataSection of getDataSectionNames(resource.type)) {
                const information = resourceStore.getDataSection(resource, dataSection);
                information.fieldIds.forEach(id => fieldIds.add(id));
                information.objectIds.forEach(id => objectIds.add(id));
            }
            resourceStore.getChildren(resource.id).forEach(visit);
        };
        const resource = resourceStore.getResource(resourceId);
        if (resource) visit(resource);
        return { fieldIds: [...fieldIds], objectIds: [...objectIds] };
    }

    return { getSentFields, getSentObjects, getUpstreamResourceIds, getAccessibleInformationFields, getAccessibleInformationObjects, getHeldInformation, storesOnlyFields };
}
