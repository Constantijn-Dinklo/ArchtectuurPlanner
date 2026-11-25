import { computed } from "vue";
import { useUIStore } from "../stores/canvas/ui.store";
import { useViewStore } from "../stores/canvas/view.store";
import { useConnectionStore } from "../stores/connection.store";
import { useResourceStore } from "../stores/resources/resource.store";



export function useSelectedNodeProjection() {
    const UIStore = useUIStore();
    const viewStore = useViewStore();

    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();

    function isNodeSelected() {
        return UIStore.selectedEntityType === 'node'
    }

    function getSelectedEntityId() {
        if(UIStore.selectedEntityType !== 'node') { return }
        const viewNode = viewStore.viewNodes.find(viewNode => viewNode.id === UIStore.selectedEntityId);
        if(!viewNode) { return }

        return viewNode.entityId;
    }

    const nodeInfo = computed(() => {
        const selectedEntityId = getSelectedEntityId();
        if(!selectedEntityId) { return }

        // Any resource: a server, an application, a script, a table, ...
        const node = resourceStore.getResource(selectedEntityId);
        if(!node) { return }

        return {
            node,
            // The connections of the resource, in either direction
            connections: connectionStore.getPartConnections(selectedEntityId)
        };
    });

    return { isNodeSelected, nodeInfo }
}
