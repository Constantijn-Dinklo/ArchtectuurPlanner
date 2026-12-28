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
// - notAtOwner: an api carries it, but the owner of the api no longer has it
// - notUsedInApi: an api carries it, but it goes through no connection of the api. Not a problem of the arrow
// - unusedApi: no connection uses the api. Only a problem of the api, not of what is in it
// Only a whole route can have these, so the information chain finds them:
// - sourceNotHeld: the source does not have the information
// - sourceMissing: a resource sends the information on, but no longer has it
// - notConnected: it is not known how it gets here from the source, at a place where nothing else says so
export type ProblemKind = 'notBrought' | 'noSource' | 'notCarried' | 'notUsed' | 'unknownWay' | 'nothingSent'
    | 'notAtOwner' | 'notUsedInApi' | 'unusedApi'
    | 'sourceNotHeld' | 'sourceMissing' | 'notConnected';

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

// Where a problem of an api is: the api itself, or an entry in it
export interface ApiPlace {
    apiId: string;
    entryId?: string;
}

// A problem of an api or of something it carries
export interface ApiProblem {
    kind: Extract<ProblemKind, 'notAtOwner' | 'notUsedInApi' | 'unusedApi'>;
    severity: ProblemSeverity;
    place: ApiPlace;
    // For the user. It starts with the way to the part that has the problem, as in the problems of an object
    text: string;
}

// The problems an arrow can have
export type ArrowProblemKind = Extract<ProblemKind, 'notCarried' | 'unknownWay' | 'nothingSent' | 'notAtOwner'>;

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
