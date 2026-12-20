import { useResourceStore } from "../stores/resources/resource.store";
import { findDataSection, getChildRule, getSendingDataSection, getSendingDataSections, type Kind } from "../types/resource.type";

export interface SendableInformation {
    id: string;
    name: string;
    // The objects it is in; empty when it is only there on its own
    objectNames: string[];
    label: string;
}

export interface MissingInformation {
    kind: Kind;
    id: string;
    name: string;
    warning: string;
}

// The information a resource can pass on to another resource: what is in its sending data sections (the output of an
// application or script, what an external element provides, the columns of a table), loose or in an object. A database or
// file location holds no information itself: it sends what the tables or files reached through it contain
export function useSendableInformationService() {
    const resourceStore = useResourceStore();

    // The resource and the children reached through it from outside it: the tables of a database, the files of a file location
    function getSenders(resourceId: string) {
        const resource = resourceStore.getResource(resourceId);
        if (!resource) return [];
        return [resource, ...resourceStore.getChildren(resourceId).filter(child => getChildRule(resource.type, child.type)?.connectedThroughParent)];
    }

    function getSendable(resourceId: string, kind: Kind): SendableInformation[] {
        const objectNames = new Map<string, Set<string>>();
        for (const sender of getSenders(resourceId)) {
            for (const entry of getSendingDataSections(sender.type).flatMap(dataSection => resourceStore.getEntries(sender, dataSection))) {
                if (entry.kind !== kind) continue;
                const names = objectNames.get(entry.informationId) ?? new Set();
                const parent = resourceStore.getEntry(entry.parentEntryId);
                if (parent) names.add(resourceStore.getInformationName('object', parent.informationId));
                objectNames.set(entry.informationId, names);
            }
        }
        return [...objectNames].map(([id, names]) => {
            const name = resourceStore.getInformationName(kind, id);
            return { id, name, objectNames: [...names], label: names.size ? `${name} (${[...names].join(', ')})` : name };
        });
    }

    const getSendableFields = (resourceId: string) => getSendable(resourceId, 'field');
    const getSendableObjects = (resourceId: string) => getSendable(resourceId, 'object');

    // What an api of the resource carries, but the resource no longer has to send: nothing can bring it to the api
    function getMissing(resourceId: string, fieldIds: string[], objectIds: string[]): MissingInformation[] {
        const resource = resourceStore.getResource(resourceId);
        const section = resource && getSendingDataSection(resource.type);
        const label = section && findDataSection(resource.type, section)?.label.toLowerCase();
        const warning = `${resource?.name ?? 'The resource'} no longer has this in its ${label ?? 'output'}, so nothing brings it to this API`;

        const sendableFieldIds = new Set(getSendableFields(resourceId).map(field => field.id));
        const sendableObjectIds = new Set(getSendableObjects(resourceId).map(informationObject => informationObject.id));
        return [
            ...objectIds.filter(id => !sendableObjectIds.has(id)).map(id => ({ kind: 'object' as const, id })),
            ...fieldIds.filter(id => !sendableFieldIds.has(id)).map(id => ({ kind: 'field' as const, id }))
        ].map(item => ({ ...item, warning, name: resourceStore.getInformationName(item.kind, item.id) }));
    }

    return { getSendableFields, getSendableObjects, getMissing };
}
