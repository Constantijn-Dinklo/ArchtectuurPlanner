import type { InformationItem, ResourceType } from "./resource.type";

export interface CanvasComponentSection {
    name: string;
    label: string;
    rows: CanvasComponentRow[];
}

export interface CanvasComponentRow {
    id: string;
    // Selecting it opens the details
    viewNodeId?: string;
    type: ResourceType;
    name: string;
    icon: string;
    // Undefined when nothing is searched
    searchMatch?: boolean;
    // Only for a script
    inputs?: InformationItem[];
    outputs?: InformationItem[];

    // What a script reads from, or what writes to a file
    incoming: CanvasComponentLink[];
    // What a script writes to, or what reads from a file
    outgoing: CanvasComponentLink[];
    // What a file contains or an endpoint uses
    held: InformationItem[];
}

export interface CanvasComponentLink {
    key: string;
    name: string;
    icon: string;
}

export function getComponentHandleId(componentId: string, side: 'in' | 'out') {
    return `component-${side}-${componentId}`;
}
