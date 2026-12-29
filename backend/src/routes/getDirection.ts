import { Direction } from "../services/informationFlow.service";

// From one resource to another in a request: { sourceId, targetId }
export function getDirection(body: any): Direction {
    const { sourceId, targetId } = body;
    if(typeof sourceId !== 'string' || typeof targetId !== 'string') throw new Error("Choose both resources");
    return { sourceId, targetId };
}
