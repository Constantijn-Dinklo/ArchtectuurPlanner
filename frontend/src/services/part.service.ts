import { useResourceStore } from "../stores/resources/resource.store";
import { getChildRule, getResourceIcon, type ResourceType } from "../types/resource.type";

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

    function getPartLabel(id: string) {
        return resourceStore.getLabel(id);
    }

    function getContainerId(id: string) {
        const resource = resourceStore.getResource(id);
        const parent = resourceStore.getResource(resource?.parentId);
        return resource && parent && getChildRule(parent.type, resource.type)?.connectedThroughParent ? parent.id : undefined;
    }

    function getHolderIds(id: string) {
        const containerId = getContainerId(id);
        return containerId ? [id, containerId] : [id];
    }

    return { getPart, getPartLabel, getContainerId, getHolderIds };
}
