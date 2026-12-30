import type { ConnectionKind } from "../../types/connection.types";
import type { ProblemSeverity } from "../../types/informationProblem.types";

export interface CanvasEdge {
    id: string;
    type: 'connection';

    source: string;
    target: string;
    // Only when that end is a row inside a node
    sourceHandle?: string;
    targetHandle?: string;

    data: {
        connectionIds: string[];
        connectionKinds: ConnectionKind[];

        sourceResourceId: string;
        targetResourceId: string;

        problemCount: number;
        severity?: ProblemSeverity;
    };

    label?: string;

    zIndex: number;
}
