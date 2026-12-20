import { useResourceStore } from "../stores/resources/resource.store";
import { getChildRule, getSendingDataSections, type Kind } from "../types/resource.type";

export interface SendableInformation {
    id: string;
    name: string;
    // The objects it is in; empty when it is only there on its own
    objectNames: string[];
    label: string;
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

    return { getSendableFields, getSendableObjects };
}
