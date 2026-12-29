import type { ProblemSeverity } from './informationProblem.types';
import type { Kind } from './resource.type';

// The problems of a row of information together: the text of all of them, and the severity of the worst
export interface ProblemSummary {
    text: string;
    severity: ProblemSeverity;
}

// A row of the information tree (InformationTree.vue): a field, or an object with what is in it. data is what the place
// showing it needs to act on it, e.g. the entry or the flows
export interface TreeItem<T = unknown> {
    key: string;
    kind: Kind;
    label: string;
    // Sets it apart from the same information elsewhere in the tree, e.g. where it came from
    hint?: string;
    problemSummary?: ProblemSummary;
    // Shown before the name of a field, e.g. ↳ for what arrived through a flow
    marker?: string;
    // Shown greyed: it is not really there, e.g. what an api carries but does not go through a connection
    muted?: boolean;
    children: TreeItem<T>[];
    data: T;
}

// Something that can be picked in the information tree picker (InformationTreePicker.vue)
export interface PickNode {
    key: string;
    kind: Kind;
    informationId: string;
    // The entry it is picked from, when it is picked out of a data section or an api
    entryId?: string;
    label: string;
    hint?: string;
    // Already there: it cannot be picked again, but what is new in it can
    present?: boolean;
    // Only shown to reach what is in it, e.g. an object for a table that only holds fields
    unpickable?: boolean;
    children: PickNode[];
}

// A group of its own in the picker, for picking that does something else, e.g. what is already here that nothing brings.
// Ticking an object there takes it whole: what is in it cannot be left out
export interface PickGroup {
    title: string;
    nodes: PickNode[];
}

// Sends what was picked, with what was picked in the extra group. Returns whether it was saved: only then the picker
// closes and forgets the picks
export type SendPicked = (picked: Picked[], pickedExtra: Picked[]) => Promise<boolean>;

// What was picked: a field, or an object without what was left out of it. into: the object it goes in, when that is
// already there; otherwise it goes on its own
export interface Picked {
    node: PickNode;
    into?: PickNode;
    leaveOut: PickNode[];
}
