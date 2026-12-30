import { Direction } from "../services/informationFlow.service";

export function getDirection(body: any): Direction {
    const { sourceResourceId, targetResourceId } = body;
    if(typeof sourceResourceId !== 'string' || typeof targetResourceId !== 'string') throw new Error("Choose both resources");
    return { sourceResourceId, targetResourceId };
}
