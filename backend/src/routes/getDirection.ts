import { Direction } from "../services/informationFlow.service";

export function getDirection(body: any): Direction {
    const { sourceId, targetId } = body;
    if(typeof sourceId !== 'string' || typeof targetId !== 'string') throw new Error("Choose both resources");
    return { sourceId, targetId };
}
