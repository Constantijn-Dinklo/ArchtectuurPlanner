import type { DataSection } from "./resource.type";

// error (red): something is broken. warning (yellow): it is worth a look
export type ProblemSeverity = 'error' | 'warning';

// What can be wrong with information:
// - notBrought: nothing brings it here from its source
// - noSource: nothing brings it here, and it has no source
// - notCarried: it is sent through an api that does not carry it
// - notUsed: it is only there to be sent, and goes nowhere
// - unknownWay: nobody knows yet how it gets there. Only a problem of the arrow, not of the information itself
// - nothingSent: no known information goes through a connection. Only a problem of the arrow
export type ProblemKind = 'notBrought' | 'noSource' | 'notCarried' | 'notUsed' | 'unknownWay' | 'nothingSent';

// Where a problem is: an entry in a data section of a resource
export interface ProblemPlace {
    resourceId: string;
    dataSection: DataSection;
    entryId: string;
}

export interface InformationProblem {
    kind: ProblemKind;
    severity: ProblemSeverity;
    place: ProblemPlace;
    // For the user. In the problems of an object it starts with the way to the part that has the problem, e.g. "Address: street: ..."
    text: string;
}

// The problems an arrow can have
export type ArrowProblemKind = Extract<ProblemKind, 'notCarried' | 'unknownWay' | 'nothingSent'>;

// Where a problem of an arrow is: the resources it is drawn between
export interface ArrowPlace {
    sourceId: string;
    targetId: string;
}

// A problem of an arrow on the canvas: one for all information or connections on it that have the same problem
export interface ArrowProblem {
    kind: ArrowProblemKind;
    severity: ProblemSeverity;
    place: ArrowPlace;
    text: string;
    // The names of the information or connections it is about. A part of an object starts with the way to it, e.g. "▱ Address: street"
    items: string[];
    // What to do about it
    hint: string;
}
