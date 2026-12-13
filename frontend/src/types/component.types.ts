import type { ResourceType } from "./resource.type";

// A resource drawn as a row inside the node of its parent on the canvas (a script, a file: see `display` in
// RESOURCE_TYPES). Edges attach to the row through its handles
// One resource section of a resource with its rows: the components of an application, its endpoints, the files of a
// file location. The label comes from the type table
export interface CanvasComponentSection {
    name: string;
    label: string;
    rows: CanvasComponentRow[];
}

export interface CanvasComponentRow {
    id: string;
    // The view node of the component: selecting it opens the details of the component
    viewNodeId?: string;
    type: ResourceType;
    name: string;
    icon: string;
    // Whether the component uses the searched information; undefined when nothing is searched
    searchMatch?: boolean;
    // Script: the information it takes in and produces, shown like the inputs and outputs of an application
    inputs?: CanvasComponentInformation;
    outputs?: CanvasComponentInformation;

    // Script: what it reads from and writes to. File: what writes to it and what reads from it
    incoming: CanvasComponentLink[];
    outgoing: CanvasComponentLink[];
    // What it holds besides an input and output: what a file contains, what an endpoint uses
    objectNames: string[];
    fieldNames: string[];
}

export interface CanvasComponentInformation {
    objects: { id: string, name: string, fieldNames: string[] }[];
    fieldNames: string[];
}

export interface CanvasComponentLink {
    key: string;
    name: string;
    icon: string;
}

// The ids of the handles of a component row; an edge to or from a component attaches to these
export function getComponentHandleId(componentId: string, side: 'in' | 'out') {
    return `component-${side}-${componentId}`;
}
