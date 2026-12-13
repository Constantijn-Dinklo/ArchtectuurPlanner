import { computed } from "vue";
import { MarkerType } from "@vue-flow/core";
import { useResourceStore } from "../stores/resources/resource.store";
import { useViewStore, type ViewNode } from "../stores/canvas/view.store";
import { useApiStore } from "../stores/api.store";
import { useConnectionStore } from "../stores/connection.store";
import type { CanvasNode } from "./types/canvasNode";
import type { CanvasEdge } from "./types/canvasEdge";
import { useUIStore } from "../stores/canvas/ui.store";
import { getCanvasEntityType, getVisibleResourceTypes, isResourceEndpointsVisible, isResourceTypeExpanded, isResourceTypeVisible, type LevelOfDetail } from "../types/levelOfDetail";
import { useEndpointStore, getEndpointTypeInfo, type Endpoint } from "../stores/endpoint.store";
import { useEndpointInformationService } from "../services/endpointInformation.service";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationTransferService } from "../services/informationTransfer.service";
import type { InformationField } from "../types/informationField.type";
import type { ResolvedInformationObject } from "../types/informationObject.type";
import { getWebsiteHref } from "../types/application.types";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import { getComponentHandleId, type CanvasComponentInformation, type CanvasComponentLink, type CanvasComponentRow } from "../types/component.types";
import { getDataSectionNames, getDisplay, getResourceIcon, isOnlyFields, type Resource, type ResourceType, type DataSection } from "../types/resource.type";
import { useCanvasEndService } from "../services/canvasEnd.service";
import { usePartService } from "../services/part.service";
import type { Connection } from "../types/connection.types";



// The default width of the resource nodes at the application level of detail. For now the database level of detail
// starts from the same width; a node can become wider when its content needs more room, for example a database
// with several tables
const DEFAULT_NODE_WIDTH_APPLICATION_LOD = 220;

// Sizes in px. The table sizes have to match the styling in TableNode.vue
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


// Where an edge starts or ends: a node, and for a component the handle of its row inside that node
interface CanvasAnchor {
    nodeId: string;
    handleId?: string;
}

// At the application level of detail the resource nodes only show their name, all as cards of the same size
const OVERVIEW_NODE_STYLE = {
    width: `${DEFAULT_NODE_WIDTH_APPLICATION_LOD}px`,
    height: '60px'
};

export function useCanvasProjection() {
    const UIStore = useUIStore();
    const viewStore = useViewStore();
    
    const resourceStore = useResourceStore();
    const informationFlowStore = useInformationFlowStore();
    const endpointStore = useEndpointStore();
    const endpointInformationService = useEndpointInformationService();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationTransferService = useInformationTransferService();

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
                    warnings: [],
                    hasError: false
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
            // A script that reads from or writes to its own resource stays inside the node: it is listed in the
            // opened row instead of drawn as a loop
            if (source.nodeId === target.nodeId) return;

            // The id is made of the view nodes of what is connected (for a component its own view node, even though
            // the edge is drawn to the node of its resource), so selecting the edge finds both ends again
            const edgeId = `${sourceViewNodeId}-${targetViewNodeId}`;

            let edge = edges.get(edgeId);

            if (!edge) {
                edge = createEdge(edgeId, source, target, sourceResourceId, targetResourceId);
                edges.set(edgeId, edge);
            }
            return edge;
        }

        // Every connection is an edge in the direction the information flows. All connections between the same two
        // shown ends share one edge. An end is drawn at the closest level that is visible: a script or file at its
        // resource while components are hidden, a table always at its database. A connection is shown per piece: writing
        // to two files of a file location is drawn to each file, and counts as two on the edge of the file location
        for(const connection of connectionStore.connections){
            for(const piece of getConnectionPieces(connection)){
                const edge = getOrCreateEdge(piece.sourceId, piece.targetId);
                if(!edge) continue;
                if(!edge.data.connectionIds.includes(connection.id)) edge.data.connectionIds.push(connection.id);
                edge.data.connectionKinds.push(connection.kind);
            }
        }


        // The same warnings are shown in the connection details when the edge is selected
        for(const edge of edges.values()) {
            const warnings = informationTransferService.getConnectionWarnings(edge.data.sourceResourceId, edge.data.targetResourceId);
            edge.data.warnings = warnings.map((warning) => warning.title);
            edge.data.hasError = warnings.some((warning) => warning.severity === 'error');
        }

        const visibleViewNodeIds = new Set(flowNodes.value.map((node) => node.id));

        // The arrow head gets the same color as the edge line in ConnectionEdge.vue
        return Array.from(edges.values())
            .filter((edge) => visibleViewNodeIds.has(edge.source) && visibleViewNodeIds.has(edge.target))
            .map((edge) => ({
            ...edge,
            markerEnd: {
                type: MarkerType.ArrowClosed,
                color: edge.data.hasError ? '#ef4444' : edge.data.warnings.length ? '#f59e0b' : '#94a3b8',
                width: 14,
                height: 14
            }
        }));
    });

    function getVisibleNodes(levelOfDetail: LevelOfDetail, viewNodes: ViewNode[]): ViewNode[]{
        const visibleResourceTypes = getVisibleResourceTypes(levelOfDetail);
        // A resource drawn as a row is inside the node of its parent, not a node of its own. A table is a card
        // inside its database: a node of its own
        return viewNodes.filter((viewNode) => {
            const resource = resourceStore.getResource(viewNode.entityId);
            if(!resource || !visibleResourceTypes.includes(getCanvasEntityType(resource.type))) return false;
            return getDisplay(resource) !== 'row';
        });
    }

    // Where an end of an edge is drawn: the node of a resource, or for a row the row inside the node of its parent,
    // with the handle on the side the edge comes in or goes out
    function getAnchor(entityId: string, side: 'in' | 'out'): CanvasAnchor | undefined {
        const resource = resourceStore.getResource(entityId);
        if(resource?.parentId && getDisplay(resource) === 'row') {
            const hostViewNodeId = entityIdToNodeMap.value.get(resource.parentId)?.id;
            return hostViewNodeId ? { nodeId: hostViewNodeId, handleId: getComponentHandleId(resource.id, side) } : undefined;
        }
        const viewNodeId = entityIdToNodeMap.value.get(entityId)?.id;
        return viewNodeId ? { nodeId: viewNodeId } : undefined;
    }

    // The connections a component is reached through on this side: those that end at it (a script), and those of the
    // flows that end at it through its resource (a file)
    function getComponentConnections(componentId: string, side: 'source' | 'target'): Connection[] {
        const connections = side === 'source' ? connectionStore.getConnectionsOutOf(componentId) : connectionStore.getConnectionsInto(componentId);
        const flows = side === 'source' ? informationFlowStore.getFlowsOutOf(componentId) : informationFlowStore.getFlowsInto(componentId);
        const ids = new Set([
            ...connections.map((connection) => connection.id),
            ...flows.filter((flow) => flow.connectionId).map((flow) => flow.connectionId!)
        ]);
        return [...ids].map((id) => connectionStore.getConnection(id)).filter((connection) => connection !== undefined);
    }

    // What a component reads from (the source of a connection to it) or writes to, as a line in its opened row
    function getConnectionLink(connection: Connection, otherId: string): CanvasComponentLink {
        const api = connection.kind === 'api' ? apiStore.getApi(connection.apiId) : undefined;
        const part = partService.getPart(otherId);
        return {
            key: `connection:${connection.id}`,
            name: api ? `${api.url} (${part?.name ?? '?'})` : partService.getPartLabel(otherId),
            icon: api ? 'pi pi-globe' : part?.icon ?? 'pi pi-box'
        };
    }

    // The information in one data section of a resource (the inputs or outputs of a script), with the fields of each object
    function getRowInformation(resource: Resource, dataSection: DataSection): CanvasComponentInformation {
        const { fieldIds, objectIds } = resourceStore.getDataSection(resource, dataSection);
        return {
            objects: objectIds
                .map((objectId) => informationObjectStore.getInformationObject(objectId))
                .filter((informationObject) => informationObject !== undefined)
                .map((informationObject) => ({
                    id: informationObject.id,
                    name: informationObject.objectName,
                    fieldNames: informationObject.informationFieldIds
                        .map((fieldId) => informationFieldStore.getInformationField(fieldId)?.fieldName)
                        .filter((name) => name !== undefined)
                })),
            fieldNames: fieldIds
                .map((fieldId) => informationFieldStore.getInformationField(fieldId)?.fieldName)
                .filter((name) => name !== undefined)
        };
    }

    // The resources inside a resource that are drawn as rows inside its node; only from the level of detail where
    // they are shown
    function projectComponentRows(resourceId: string): CanvasComponentRow[] | undefined {
        if(!isResourceTypeVisible(UIStore.levelOfDetail, 'component')) return;

        return resourceStore.getChildren(resourceId)
            .filter((component) => getDisplay(component) === 'row' && isResourceTypeVisible(UIStore.levelOfDetail, getCanvasEntityType(component.type)))
            .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))
            .map((component) => {
                const dataSections = getDataSectionNames(component.type);
                const contains = resourceStore.getDataSection(component, 'contains');
                // What writes to it and what it is read by: for a file the parts that write it or read it
                const incoming = getComponentConnections(component.id, 'target');
                const outgoing = getComponentConnections(component.id, 'source');

                return {
                    id: component.id,
                    viewNodeId: entityIdToNodeMap.value.get(component.id)?.id,
                    type: component.type,
                    name: component.name,
                    icon: getResourceIcon(component),
                    searchMatch: componentMatchesSearch(component),
                    inputs: dataSections.includes('input') ? getRowInformation(component, 'input') : undefined,
                    outputs: dataSections.includes('output') ? getRowInformation(component, 'output') : undefined,
                    incoming: incoming.map((connection) => getConnectionLink(connection, connection.source.id)),
                    outgoing: outgoing.map((connection) => getConnectionLink(connection, connection.target.id)),
                    objectNames: contains.objectIds
                        .map((objectId) => informationObjectStore.getInformationObject(objectId)?.objectName)
                        .filter((name) => name !== undefined),
                    fieldNames: contains.fieldIds
                        .map((fieldId) => informationFieldStore.getInformationField(fieldId)?.fieldName)
                        .filter((name) => name !== undefined)
                };
            });
    }

    // How each type of resource becomes a node. A type without one (a script, a file) is a row inside its parent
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

        // Tables are laid out automatically inside their database, so a database can hold many tables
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

    // Places the tables of every database in a grid that is as square as possible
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

    // Whether the names match the searched InformationField and/or InformationObject; undefined when nothing is searched
    function matchesSearch(fieldNames: string[], objectNames: string[]): boolean | undefined {
        const fieldSearch = UIStore.informationFieldSearch.trim().toLowerCase();
        const objectSearch = UIStore.informationObjectSearch.trim().toLowerCase();
        if(!fieldSearch && !objectSearch) { return undefined; }

        const matchesField = !fieldSearch || fieldNames.some((name) => name.toLowerCase().includes(fieldSearch));
        const matchesObject = !objectSearch || objectNames.some((name) => name.toLowerCase().includes(objectSearch));
        return matchesField && matchesObject;
    }

    // The names of the information, and of the objects it holds. A resource that only holds fields (a table) holds an
    // object when it has a field for each of the fields of the object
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
                    if(informationObject.informationFieldIds.length && informationObject.informationFieldIds.every((id) => columns.has(id))) {
                        objectIds.add(informationObject.id);
                    }
                }
            }
        }
        const objects = [...objectIds]
            .map((id) => informationObjectStore.getInformationObject(id))
            .filter((informationObject) => informationObject !== undefined);
        // The fields of the objects it holds count as well
        objects.forEach((informationObject) => informationObject.informationFieldIds.forEach((id) => fieldIds.add(id)));
        return {
            fieldNames: [...fieldIds]
                .map((id) => informationFieldStore.getInformationField(id)?.fieldName)
                .filter((name) => name !== undefined),
            objectNames: objects.map((informationObject) => informationObject.objectName)
        };
    }

    // A row matches on everything it holds: the inputs and outputs of a script, the contents of a file
    function componentMatchesSearch(component: Resource): boolean | undefined {
        const { fieldNames, objectNames } = getInformationNames([component]);
        return matchesSearch(fieldNames, objectNames);
    }

    // Nodes that hold the searched InformationField and/or InformationObject are highlighted, all others are dimmed.
    // A resource also matches when what is inside it holds the searched information (a script, a table, a file)
    function getSearchClass(resource: Resource): string {
        if(matchesSearch([], []) === undefined) { return ''; }

        const matches = (candidate: Resource): boolean =>
            !!componentMatchesSearch(candidate) || resourceStore.getChildren(candidate.id).some(matches);
        return matches(resource) ? ' search-match' : ' search-dimmed';
    }

    // The node a resource is drawn inside of: the node of its parent (a database in its server, a table in its
    // database). A row is not a node, so it has no parent node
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

    function getMissingEndpointNames(endpoint: Endpoint) {
        const missing = endpointInformationService.getMissingInformation(endpoint);
        return {
            missingObjectNames: missing.objects.map((informationObject) => informationObject.objectName),
            missingFieldNames: missing.fields.map((field) => field.fieldName)
        };
    }

    function projectApplicationNode(application: Resource) {
        let label = application.name;
        if(application.version){
            label += ' (' + application.version + ')'
        }

        // At the application level the node only shows its name, as a bigger card
        let style: Record<string, string> = { ...OVERVIEW_NODE_STYLE };
        let inputInformationFields: InformationField[] | undefined = undefined;
        let outputInformationFields: InformationField[] | undefined = undefined;
        let inputInformationObjects: ResolvedInformationObject[] | undefined = undefined;
        let outputInformationObjects: ResolvedInformationObject[] | undefined = undefined;
        if(isResourceTypeExpanded(UIStore.levelOfDetail, 'application')){
            style = {
                width: `${DEFAULT_NODE_WIDTH_APPLICATION_LOD}px`,
                // minHeight instead of height, so the node grows with its information fields and objects
                minHeight: '100px'
            }
            inputInformationFields = resourceStore.getDataSectionFields(application, 'input');
            outputInformationFields = resourceStore.getDataSectionFields(application, 'output');
            inputInformationObjects = resourceStore.getDataSectionObjects(application, 'input');
            outputInformationObjects = resourceStore.getDataSectionObjects(application, 'output');
        }

        // At the detail level the node also lists the endpoints of the application
        const endpoints = isResourceEndpointsVisible(UIStore.levelOfDetail, 'application')
            ? endpointStore.getResourceEndpoints(application.id).map((endpoint) => ({
                id: endpoint.id,
                name: endpoint.name,
                icon: getEndpointTypeInfo(endpoint.type).icon,
                objectNames: endpoint.informationObjectIds
                    .map((objectId) => informationObjectStore.getInformationObject(objectId)?.objectName)
                    .filter((name) => name !== undefined),
                fieldNames: endpoint.informationFieldIds
                    .map((fieldId) => informationFieldStore.getInformationField(fieldId)?.fieldName)
                    .filter((name) => name !== undefined),
                ...getMissingEndpointNames(endpoint)
            }))
            : undefined;

        return {
            type: 'application',
            style,
            data:{
                label,
                resourceId: application.id,
                websiteHref: application.hosting === 'saas' && application.websiteUrl
                    ? getWebsiteHref(application.websiteUrl)
                    : undefined,
                inputInformationFields,
                outputInformationFields,
                inputInformationObjects,
                outputInformationObjects,
                endpoints,
                components: projectComponentRows(application.id)
            }
        }
    }

    function projectDatabaseNode(database: Resource) {
        const tableCount = resourceStore.getChildren(database.id, 'table').length;
        // Tables are components of the database
        const showTables = isResourceTypeVisible(UIStore.levelOfDetail, 'component');
        const layout = databaseLayouts.value.get(database.id);

        return {
            type: 'database',
            // The database has the same size at every level of detail, so it stays in place while zooming.
            // At the application level it only shows its name, from the database level on also its tables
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

    // An external element is a black box. At the application level only its name is shown,
    // at lower levels also which information it provides and receives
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
                providedInformationFields: resourceStore.getDataSectionFields(external, 'provides'),
                providedInformationObjects: resourceStore.getDataSectionObjects(external, 'provides'),
                receivedInformationFields: resourceStore.getDataSectionFields(external, 'receives'),
                receivedInformationObjects: resourceStore.getDataSectionObjects(external, 'receives')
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
                // At the database level the node has a banner like the application node
                expanded: UIStore.levelOfDetail !== 'application',
                components: projectComponentRows(fileLocation.id)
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