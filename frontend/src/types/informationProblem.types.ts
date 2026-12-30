import type { DataSection } from "./resource.type";

export type ProblemSeverity = 'error' | 'warning';

// What each kind means, and how severe it is: docs/problems.md
export type ProblemKind = 'notBrought' | 'noSource' | 'notCarried' | 'notUsed' | 'unknownKind' | 'nothingSent'
    | 'notAtOwner' | 'notUsedInApi' | 'unusedApi'
    | 'sourceNotHeld' | 'sourceMissing' | 'notConnected';

export interface ProblemPlace {
    resourceId: string;
    dataSection: DataSection;
    entryId: string;
}

export interface InformationProblem {
    kind: ProblemKind;
    severity: ProblemSeverity;
    place: ProblemPlace;
    // For a part of an object it starts with the way to it, e.g. "Address: street: ..."
    text: string;
}

export interface ApiPlace {
    apiId: string;
    // Without it, the problem is of the api itself
    entryId?: string;
}

export interface ApiProblem {
    kind: Extract<ProblemKind, 'notAtOwner' | 'notUsedInApi' | 'unusedApi'>;
    severity: ProblemSeverity;
    place: ApiPlace;
    text: string;
}

export type ArrowProblemKind = Extract<ProblemKind, 'notCarried' | 'unknownKind' | 'nothingSent' | 'notAtOwner'>;

export interface ArrowPlace {
    sourceResourceId: string;
    targetResourceId: string;
}

export interface ArrowProblem {
    kind: ArrowProblemKind;
    severity: ProblemSeverity;
    place: ArrowPlace;
    text: string;
    // The names of the information or connections that have the problem
    items: string[];
    // How to solve it
    hint: string;
}
