import { useResourceStore } from "../stores/resources/resource.store";
import { getChildRule, getResourceIcon, type ResourceType } from "../types/resource.type";

// A part is anything a connection or relation can end at: a resource that holds information, or one through which
// those are reached (a database, a file location)
export interface PartInfo {
    id: string;
    name: string;
    type: ResourceType;
    icon: string;
    // The resource it is inside of
    hostId?: string;
}

export function usePartService() {
    const resourceStore = useResourceStore();

    function getPart(id: string): PartInfo | undefined {
        const resource = resourceStore.getResource(id);
        if (!resource) return undefined;
        return { id, name: resource.name, type: resource.type, icon: getResourceIcon(resource), hostId: resource.parentId ?? undefined };
    }

    // E.g. "Webshop", or "Nightly import (on Webshop)"
    function getPartLabel(id: string) {
        return resourceStore.getLabel(id);
    }

    // The resource a table or file is reached through from outside (its database or file location), or undefined for
    // a resource that is connected itself
    function getContainerId(id: string) {
        const resource = resourceStore.getResource(id);
        const parent = resourceStore.getResource(resource?.parentId);
        return resource && parent && getChildRule(parent.type, resource.type)?.connectedThroughParent ? parent.id : undefined;
    }

    // A part and the part it is reached through. A connection end holds a relation end when it is one of these
    function getHolderIds(id: string) {
        const containerId = getContainerId(id);
        return containerId ? [id, containerId] : [id];
    }

    return { getPart, getPartLabel, getContainerId, getHolderIds };
}
