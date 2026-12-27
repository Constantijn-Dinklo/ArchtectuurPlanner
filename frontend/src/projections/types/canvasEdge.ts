import type { ConnectionKind } from "../../types/connection.types";
import type { ProblemSeverity } from "../../types/informationProblem.types";

export interface CanvasEdge {
    id: string;
    type: 'connection';

    source: string;
    target: string;
    // Set when the edge starts or ends at a component row inside a node
    sourceHandle?: string;
    targetHandle?: string;

    data: {
        // The connections over this edge, and their kinds (for the icons)
        connectionIds: string[];
        connectionKinds: ConnectionKind[];
        // Scripts (inside an application or file location) over this edge

        sourceResourceId: string;
        targetResourceId: string;

        // How many problems there are on this edge, and the worst severity of them: red for an error, yellow for a warning
        problemCount: number;
        severity?: ProblemSeverity;
    };

    label?: string;

    zIndex: number;
}
