import type { DataSection } from "./resource.type";

// error (red): something is broken. warning (yellow): it is worth a look
export type ProblemSeverity = 'error' | 'warning';

// What can be wrong with information:
// - notBrought: nothing brings it here from its source
// - noSource: nothing brings it here, and it has no source
// - notCarried: it is sent through an api that does not carry it
// - notUsed: it is only there to be sent, and goes nowhere
export type ProblemKind = 'notBrought' | 'noSource' | 'notCarried' | 'notUsed';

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
