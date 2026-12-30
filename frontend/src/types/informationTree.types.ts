import type { ProblemSeverity } from './informationProblem.types';
import type { Kind } from './resource.type';

export interface ProblemSummary {
    text: string;
    severity: ProblemSeverity;
}

export interface TreeItem<T = unknown> {
    key: string;
    kind: Kind;
    label: string;
    // Sets it apart from the same information elsewhere in the tree, e.g. where it came from
    hint?: string;
    problemSummary?: ProblemSummary;
    // Shown before the name, e.g. ↳ for what arrived through a flow
    marker?: string;
    // Only shown for context, in grey
    muted?: boolean;
    children: TreeItem<T>[];
    // What the component that shows the tree needs to act on the row, e.g. the entry
    data: T;
}

export interface PickNode {
    key: string;
    kind: Kind;
    informationId: string;
    // Only when it is picked out of a data section or an api
    entryId?: string;
    label: string;
    hint?: string;
    // Already there: it cannot be picked again, but what is new in it can
    present?: boolean;
    // Only shown to reach what is in it
    unpickable?: boolean;
    children: PickNode[];
}

// A second group in the picker. An object ticked there is taken whole
export interface PickGroup {
    title: string;
    nodes: PickNode[];
}

// Returns whether everything was saved: only then the picker closes and forgets the picks
export type SendPicked = (picked: Picked[], pickedExtra: Picked[]) => Promise<boolean>;

export interface Picked {
    node: PickNode;
    // The object that is already there it goes in; without it, it goes on its own
    into?: PickNode;
    leaveOut: PickNode[];
}
