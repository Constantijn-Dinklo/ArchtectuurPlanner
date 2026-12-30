import { computed } from "vue";
import { MarkerType } from "@vue-flow/core";
import { useResourceStore } from "../stores/resources/resource.store";
import { useViewStore, type ViewNode } from "../stores/canvas/view.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import type { CanvasNode } from "./types/canvasNode";
import type { CanvasEdge } from "./types/canvasEdge";
import { useUIStore } from "../stores/canvas/ui.store";
import { getCanvasEntityType, getVisibleResourceTypes, isResourceTypeExpanded, isResourceTypeVisible, type LevelOfDetail } from "../types/levelOfDetail";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { getWorstSeverity, useInformationProblemsService } from "../services/informationProblems.service";
import { getWebsiteHref } from "../types/application.types";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { getComponentHandleId, type CanvasComponentLink, type CanvasComponentRow, type CanvasComponentSection } from "../types/component.types";
import { getDataSectionNames, getDisplay, getResourceIcon, isOnlyFields, RESOURCE_TYPES, type Resource, type ResourceType, type InformationItem } from "../types/resource.type";
import { useCanvasEndService } from "../services/canvasEnd.service";
import { usePartService } from "../services/part.service";
import type { Connection } from "../types/connection.types";



const DEFAULT_NODE_WIDTH_APPLICATION_LOD = 220;

// In px. The table sizes have to match the styling in TableNode.vue
const TABLE_LAYOUT = {
    tableWidth: 110,
    tableHeaderHeight: 20,
    tableRowHeight: 13,
    tablePaddingBottom: 3,
    gap: 8,
    databasePadding: 10,
    databaseHeaderHeight: 38,
    emptyDatabaseWidth: DEFAULT_NODE_WIDTH_APPLICATION_LOD,
    emptyDatabaseHeight: 70
};

interface DatabaseLayout {
    tablePositions: Map<string, { x: number, y: number }>;
    width: number;
    height: number;
}


interface CanvasAnchor {
    nodeId: string;
    // Only for a row inside the node
    handleId?: string;
}

const OVERVIEW_NODE_STYLE = {
    width: `${DEFAULT_NODE_WIDTH_APPLICATION_LOD}px`,
    height: '60px'
};

export function useCanvasProjection() {
    const UIStore = useUIStore();
    const viewStore = useViewStore();
    
    const resourceStore = useResourceStore();
    const informationFlowStore = useInformationFlowStore();
    const informationObjectStore = useInformationObjectStore();
    const informationProblemsService = useInformationProblemsService();

    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();
    const { getConnectionPieces } = useCanvasEndService();
    const partService = usePartService();

    const entityIdToNodeMap = computed(() => {
        const map = new Map<string, ViewNode>();
        for(const node of viewStore.viewNodes){
            map.set(node.entityId, node);
        }
        return map;
    });

    const flowNodes = computed(() => {
        const visibleNodes = getVisibleNodes(UIStore.levelOfDetail, viewStore.viewNodes);
        const viewNodes = visibleNodes.map((viewNode) => resolveViewNode(viewNode)).filter(node => node !== undefined);
        return viewNodes;
    });

    const flowEdges = computed(() => {
        const edges: Map<string, CanvasEdge> = new Map<string, CanvasEdge>();

        function createEdge(
            id: string,
            source: CanvasAnchor,
            target: CanvasAnchor,
            sourceResourceId: string,
            targetResourceId: string
        ): CanvasEdge {
            return {
                id,
                type: 'connection',
                source: source.nodeId,
                target: target.nodeId,
                sourceHandle: source.handleId,
                targetHandle: target.handleId,
                data: {
                    connectionIds: [],
                    connectionKinds: [],
                    sourceResourceId,
                    targetResourceId,
                    problemCount: 0
                },
                zIndex: 10,
            };
        }

        function getOrCreateEdge(sourceResourceId: string, targetResourceId: string): CanvasEdge | undefined {
            const sourceViewNodeId = entityIdToNodeMap.value.get(sourceResourceId)?.id;
            const targetViewNodeId = entityIdToNodeMap.value.get(targetResourceId)?.id;
            const source = getAnchor(sourceResourceId, 'out');
            const target = getAnchor(targetResourceId, 'in');

            if (!sourceViewNodeId || !targetViewNodeId || !source || !target) return;
            // A script connected to its own parent is listed in its opened row, not drawn as a loop
            if (source.nodeId === target.nodeId) return;

            // The view nodes of what is connected, not of where it is drawn: selecting the edge finds both ends with it
            const edgeId = `${sourceViewNodeId}-${targetViewNodeId}`;

            let edge = edges.get(edgeId);

            if (!edge) {
                edge = createEdge(edgeId, source, target, sourceResourceId, targetResourceId);
                edges.set(edgeId, edge);
            }
            return edge;
        }

        for(const connection of connectionStore.connections){
            for(const piece of getConnectionPieces(connection)){
                const edge = getOrCreateEdge(piece.sourceResourceId, piece.targetResourceId);
                if(!edge) continue;
                if(!edge.data.connectionIds.includes(connection.id)) edge.data.connectionIds.push(connection.id);
                edge.data.connectionKinds.push(connection.kind);
            }
        }


        for(const edge of edges.values()) {
            const problems = informationProblemsService.getArrowProblems(edge.data.sourceResourceId, edge.data.targetResourceId);
            edge.data.problemCount = problems.length;
            edge.data.severity = getWorstSeverity(problems);
        }

        const visibleViewNodeIds = new Set(flowNodes.value.map((node) => node.id));

        // The same colours as the line in ConnectionEdge.vue
        return Array.from(edges.values())
            .filter((edge) => visibleViewNodeIds.has(edge.source) && visibleViewNodeIds.has(edge.target))
            .map((edge) => ({
            ...edge,
            markerEnd: {
                type: MarkerType.ArrowClosed,
                color: edge.data.severity === 'error' ? '#ef4444' : edge.data.severity === 'warning' ? '#f59e0b' : '#94a3b8',
                width: 14,
                height: 14
            }
        }));
    });

    function getVisibleNodes(levelOfDetail: LevelOfDetail, viewNodes: ViewNode[]): ViewNode[]{
        const visibleResourceTypes = getVisibleResourceTypes(levelOfDetail);
        return viewNodes.filter((viewNode) => {
            const resource = resourceStore.getResource(viewNode.entityId);
            if(!resource || !visibleResourceTypes.includes(getCanvasEntityType(resource.type))) return false;
            return getDisplay(resource) !== 'row';
        });
    }

    function getAnchor(entityId: string, side: 'in' | 'out'): CanvasAnchor | undefined {
        const resource = resourceStore.getResource(entityId);
        if(resource?.parentId && getDisplay(resource) === 'row') {
            const hostViewNodeId = entityIdToNodeMap.value.get(resource.parentId)?.id;
            return hostViewNodeId ? { nodeId: hostViewNodeId, handleId: getComponentHandleId(resource.id, side) } : undefined;
        }
        const viewNodeId = entityIdToNodeMap.value.get(entityId)?.id;
        return viewNodeId ? { nodeId: viewNodeId } : undefined;
    }

    function getComponentConnections(componentId: string, side: 'source' | 'target'): Connection[] {
        const connections = side === 'source' ? connectionStore.getConnectionsOutOf(componentId) : connectionStore.getConnectionsInto(componentId);
        const flows = side === 'source' ? informationFlowStore.getFlowsOutOf(componentId) : informationFlowStore.getFlowsInto(componentId);
        const ids = new Set([
            ...connections.map((connection) => connection.id),
            ...flows.filter((flow) => flow.connectionId).map((flow) => flow.connectionId!)
        ]);
        return [...ids].map((id) => connectionStore.getConnection(id)).filter((connection) => connection !== undefined);
    }

    function getConnectionLink(connection: Connection, otherId: string): CanvasComponentLink {
        const api = connection.kind === 'api' ? apiStore.getApi(connection.apiId) : undefined;
        const part = partService.getPart(otherId);
        return {
            key: `connection:${connection.id}`,
            name: api ? `${api.url} (${part?.name ?? '?'})` : partService.getPartLabel(otherId),
            icon: api ? 'pi pi-globe' : part?.icon ?? 'pi pi-box'
        };
    }

    function projectComponentSections(resource: Resource): CanvasComponentSection[] | undefined {
        if(!isResourceTypeVisible(UIStore.levelOfDetail, 'component')) return;

        const children = resourceStore.getChildren(resource.id)
            .filter((component) => getDisplay(component) === 'row' && isResourceTypeVisible(UIStore.levelOfDetail, getCanvasEntityType(component.type)));
        return RESOURCE_TYPES[resource.type].resourceSections
            .map((section) => ({
                name: section.name,
                label: section.label,
                rows: projectComponentRows(children.filter((child) => child.type in section.holds))
            }))
            .filter((section) => section.rows.length);
    }

    function projectComponentRows(components: Resource[]): CanvasComponentRow[] {
        return [...components]
            .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))
            .map((component) => {
                const dataSections = getDataSectionNames(component.type);
                const held = dataSections
                    .filter((dataSection) => dataSection !== 'input' && dataSection !== 'output')
                    .flatMap((dataSection) => resourceStore.getInformationItems(component, dataSection));
                const incoming = getComponentConnections(component.id, 'target');
                const outgoing = getComponentConnections(component.id, 'source');

                return {
                    id: component.id,
                    viewNodeId: entityIdToNodeMap.value.get(component.id)?.id,
                    type: component.type,
                    name: component.name,
                    icon: getResourceIcon(component),
                    searchMatch: componentMatchesSearch(component),
                    inputs: dataSections.includes('input') ? resourceStore.getInformationItems(component, 'input') : undefined,
                    outputs: dataSections.includes('output') ? resourceStore.getInformationItems(component, 'output') : undefined,
                    incoming: incoming.map((connection) => getConnectionLink(connection, connection.sourceResource.id)),
                    outgoing: outgoing.map((connection) => getConnectionLink(connection, connection.targetResource.id)),
                    held
                };
            });
    }

    const NODE_PROJECTIONS: Partial<Record<ResourceType, (resource: Resource) => Omit<CanvasNode, 'id' | 'position'>>> = {
        application: projectApplicationNode,
        database: projectDatabaseNode,
        server: projectServerNode,
        table: projectTableNode,
        external: projectExternalNode,
        fileLocation: projectFileLocationNode
    };

    function resolveViewNode(viewNode: ViewNode): CanvasNode | undefined {
        const resource = resourceStore.getResource(viewNode.entityId);
        if(!resource) { return; }
        const project = NODE_PROJECTIONS[resource.type];
        if(!project) { return; }
        const parent = getParentViewNode(resource);
        const parentResource = resourceStore.getResource(resource.parentId);

        const hasVisibleParent = parent && parentResource && isResourceTypeVisible(UIStore.levelOfDetail, getCanvasEntityType(parentResource.type));
        let position = hasVisibleParent ? calculateChildPosition(parent, viewNode) : viewNode.position

        const tableLayoutPosition = getDisplay(resource) === 'table' && hasVisibleParent && resource.parentId
            ? databaseLayouts.value.get(resource.parentId)?.tablePositions.get(resource.id)
            : undefined;
        if(tableLayoutPosition) {
            position = tableLayoutPosition;
        }

        const node: CanvasNode = {
            ...project(resource),
            id: viewNode.id,
            position: position,
            parentNode: hasVisibleParent ? parent.id : undefined,
            parentPosition: parent?.position,
            extent: parent ? 'parent' : undefined,
            draggable: tableLayoutPosition ? false : undefined,
            class: resource.type + getSearchClass(resource)
        }
        return node;
    }

    function getTableHeight(table: Resource) {
        const rowCount = Math.max(resourceStore.getDataSection(table, 'contains').fieldIds.length, 1);
        return TABLE_LAYOUT.tableHeaderHeight + rowCount * TABLE_LAYOUT.tableRowHeight + TABLE_LAYOUT.tablePaddingBottom;
    }

    const databaseLayouts = computed(() => {
        const layouts = new Map<string, DatabaseLayout>();
        const {
            tableWidth,
            gap,
            databasePadding,
            databaseHeaderHeight,
            emptyDatabaseWidth,
            emptyDatabaseHeight
        } = TABLE_LAYOUT;

        for(const database of resourceStore.getByType('database')) {
            const databaseId = database.id;
            const tables = resourceStore.getChildren(databaseId, 'table');
            if(!tables.length) {
                layouts.set(databaseId, { tablePositions: new Map(), width: emptyDatabaseWidth, height: emptyDatabaseHeight });
                continue;
            }
            const sortedTables = [...tables].sort((a, b) => a.name.localeCompare(b.name));
            const columnCount = Math.ceil(Math.sqrt(sortedTables.length));
            const tablePositions = new Map<string, { x: number, y: number }>();

            let y = databaseHeaderHeight;
            for(let rowStart = 0; rowStart < sortedTables.length; rowStart += columnCount) {
                const row = sortedTables.slice(rowStart, rowStart + columnCount);
                row.forEach((table, columnIndex) => {
                    tablePositions.set(table.id, {
                        x: databasePadding + columnIndex * (tableWidth + gap),
                        y
                    });
                });
                y += Math.max(...row.map(getTableHeight)) + gap;
            }

            layouts.set(databaseId, {
                tablePositions,
                width: Math.max(emptyDatabaseWidth, 2 * databasePadding + columnCount * tableWidth + (columnCount - 1) * gap),
                height: Math.max(emptyDatabaseHeight, y - gap + databasePadding)
            });
        }

        return layouts;
    });

    function matchesSearch(fieldNames: string[], objectNames: string[]): boolean | undefined {
        const fieldSearch = UIStore.informationFieldSearch.trim().toLowerCase();
        const objectSearch = UIStore.informationObjectSearch.trim().toLowerCase();
        if(!fieldSearch && !objectSearch) { return undefined; }

        const matchesField = !fieldSearch || fieldNames.some((name) => name.toLowerCase().includes(fieldSearch));
        const matchesObject = !objectSearch || objectNames.some((name) => name.toLowerCase().includes(objectSearch));
        return matchesField && matchesObject;
    }

    function getInformationNames(resources: Resource[]) {
        const fieldIds = new Set<string>();
        const objectIds = new Set<string>();
        for(const resource of resources) {
            for(const dataSection of getDataSectionNames(resource.type)) {
                const information = resourceStore.getDataSection(resource, dataSection);
                information.fieldIds.forEach((id) => fieldIds.add(id));
                information.objectIds.forEach((id) => objectIds.add(id));
            }
            for(const dataSection of getDataSectionNames(resource.type).filter((name) => isOnlyFields(resource.type, name))) {
                const columns = new Set(resourceStore.getDataSection(resource, dataSection).fieldIds);
                for(const informationObject of informationObjectStore.informationObjects.values()) {
                    const fieldsOfObject = [...informationObjectStore.getContents([informationObject.id]).fieldIds];
                    if(fieldsOfObject.length && fieldsOfObject.every((id) => columns.has(id))) {
                        objectIds.add(informationObject.id);
                    }
                }
            }
        }
        return {
            fieldNames: [...fieldIds].map((id) => resourceStore.getInformationName('field', id)),
            objectNames: [...objectIds].map((id) => resourceStore.getInformationName('object', id))
        };
    }

    function componentMatchesSearch(component: Resource): boolean | undefined {
        const { fieldNames, objectNames } = getInformationNames([component]);
        return matchesSearch(fieldNames, objectNames);
    }

    function getSearchClass(resource: Resource): string {
        if(matchesSearch([], []) === undefined) { return ''; }

        const matches = (candidate: Resource): boolean =>
            !!componentMatchesSearch(candidate) || resourceStore.getChildren(candidate.id).some(matches);
        return matches(resource) ? ' search-match' : ' search-dimmed';
    }

    function getParentViewNode(resource: Resource): ViewNode | undefined {
        if(!resource.parentId || getDisplay(resource) === 'row') return undefined;
        return entityIdToNodeMap.value.get(resource.parentId);
    }

    function calculateChildPosition(parent: ViewNode, child: ViewNode) {
        return {
            x: child.position.x - parent.position.x,
            y: child.position.y - parent.position.y
        }
    }

    function projectApplicationNode(application: Resource) {
        let label = application.name;
        if(application.version){
            label += ' (' + application.version + ')'
        }

        let style: Record<string, string> = { ...OVERVIEW_NODE_STYLE };
        let inputs: InformationItem[] | undefined = undefined;
        let outputs: InformationItem[] | undefined = undefined;
        if(isResourceTypeExpanded(UIStore.levelOfDetail, 'application')){
            style = {
                width: `${DEFAULT_NODE_WIDTH_APPLICATION_LOD}px`,
                // minHeight instead of height, so the node grows with its information fields and objects
                minHeight: '100px'
            }
            inputs = resourceStore.getInformationItems(application, 'input');
            outputs = resourceStore.getInformationItems(application, 'output');
        }

        return {
            type: 'application',
            style,
            data:{
                label,
                resourceId: application.id,
                websiteHref: application.hosting === 'saas' && application.websiteUrl
                    ? getWebsiteHref(application.websiteUrl)
                    : undefined,
                inputs,
                outputs,
                components: projectComponentSections(application)
            }
        }
    }

    function projectDatabaseNode(database: Resource) {
        const tableCount = resourceStore.getChildren(database.id, 'table').length;
        const showTables = isResourceTypeVisible(UIStore.levelOfDetail, 'component');
        const layout = databaseLayouts.value.get(database.id);

        return {
            type: 'database',
            style: {
                width: `${layout?.width ?? TABLE_LAYOUT.emptyDatabaseWidth}px`,
                height: `${layout?.height ?? TABLE_LAYOUT.emptyDatabaseHeight}px`
            },
            data: {
                label: database.name,
                engine: database.engine,
                tableCount,
                canAddTables: showTables,
                resourceId: database.id
            }
        }
    }

    function projectTableNode(table: Resource) {
        return {
            type: 'table',
            style: {
                width: `${TABLE_LAYOUT.tableWidth}px`,
                height: `${getTableHeight(table)}px`
            },
            data: {
                label: table.name,
                resourceId: table.id
            }
        }
    }

    function projectExternalNode(external: Resource) {
        const expanded = isResourceTypeExpanded(UIStore.levelOfDetail, 'external');

        return {
            type: 'external',
            style: expanded ? { width: `${DEFAULT_NODE_WIDTH_APPLICATION_LOD}px` } : { ...OVERVIEW_NODE_STYLE },
            data: {
                label: external.name,
                resourceId: external.id,
                kind: external.kind ?? 'unknown',
                externalOrganisation: external.externalOrganisation ?? '',
                expanded,
                provided: resourceStore.getInformationItems(external, 'provides'),
                received: resourceStore.getInformationItems(external, 'receives')
            }
        }
    }

    function projectFileLocationNode(fileLocation: Resource) {
        return {
            type: 'fileLocation',
            style: UIStore.levelOfDetail === 'application' ? { ...OVERVIEW_NODE_STYLE } : { width: `${DEFAULT_NODE_WIDTH_APPLICATION_LOD}px` },
            data: {
                label: fileLocation.name,
                resourceId: fileLocation.id,
                expanded: UIStore.levelOfDetail !== 'application',
                components: projectComponentSections(fileLocation)
            }
        }
    }

    function projectServerNode(server: Resource) {
        return {
            type: 'default',
            style: {
                width: '600px',
                height: '300px'
            },
            data: {
                label: server.name,
                resourceId: server.id
            }
        }
    }

    return {
        flowNodes,
        flowEdges
    };
}