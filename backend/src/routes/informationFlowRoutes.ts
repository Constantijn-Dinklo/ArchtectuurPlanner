import express, { Router, Response } from "express";

import { runInTransaction } from "../config/transaction";
import { AuthenticatedRequest, getUser } from "../middelware";
import InformationFlow from "../models/information/informationFlow.model";
import { addComesFrom, addInformationFlow, moveFlowToConnection, removeFlowsBetween, removeInformationFlows, sendPicks, ChosenWay, PickToSend } from "../services/informationFlow.service";
import { Kind, KINDS } from "../types/information.type";
import { DATA_SECTION_NAMES, DataSection } from "../types/resource.type";
import { getDirection } from "./getDirection";

const router: Router = express.Router();

function getKind(value: unknown) {
    if(!KINDS.includes(value as Kind)) throw new Error("Unknown kind of information");
    return value as Kind;
}

// One end of a flow in a request: { resourceId, dataSection }, both always given, and the entry when it is chosen
function getEnd(value: any) {
    if(!value || typeof value.resourceId !== 'string') throw new Error("Choose both ends of the flow");
    if(!DATA_SECTION_NAMES.includes(value.dataSection)) throw new Error("Choose the data section of both ends of the flow");
    return {
        resourceId: value.resourceId,
        dataSection: value.dataSection as DataSection,
        entryId: typeof value.entryId === 'string' ? value.entryId : undefined,
        parentEntryId: typeof value.parentEntryId === 'string' ? value.parentEntryId : null
    };
}

// Entries in what is sent that stay behind
function getLeaveOut(value: unknown) {
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : undefined;
}

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        res.json(await InformationFlow.find({ environmentId: user.environmentId }));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// What a resource receives from or sends to another resource, added by hand. The receiver gets the information as well
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const flow = await addInformationFlow(getUser(req), {
            kind: getKind(req.body.kind),
            informationId: req.body.informationId,
            source: getEnd(req.body.source),
            target: getEnd(req.body.target),
            connectionId: req.body.connectionId ?? null,
            leaveOut: getLeaveOut(req.body.leaveOut)
        });
        res.status(201).json(flow);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// One thing that was picked: { type, ... }. The type says what is done with it, and so what else it has
function getPick(value: any): PickToSend {
    if(value?.type !== 'send') throw new Error("Unknown kind of pick");
    if(typeof value.informationId !== 'string' || typeof value.entryId !== 'string') throw new Error("Choose the information to send");
    return {
        type: 'send',
        kind: getKind(value.kind),
        informationId: value.informationId,
        entryId: value.entryId,
        parentEntryId: typeof value.parentEntryId === 'string' ? value.parentEntryId : null,
        leaveOut: getLeaveOut(value.leaveOut)
    };
}

// Everything that was picked to go from one data section to another: { source, target, connectionId?, picks }
router.post('/sendPicks', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const { connectionId, picks } = req.body;
        if(!Array.isArray(picks) || !picks.length) throw new Error("Choose the information to send");
        const source = getEnd(req.body.source);
        const target = getEnd(req.body.target);
        const toSend = {
            source: { resourceId: source.resourceId, dataSection: source.dataSection },
            target: { resourceId: target.resourceId, dataSection: target.dataSection },
            connectionId: typeof connectionId === 'string' ? connectionId : null,
            picks: picks.map(getPick)
        };
        res.status(201).json(await runInTransaction(() => sendPicks(user, toSend)));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// The way chosen for a connection that has none yet: { kind: 'api', apiId } or { kind: 'unknown' }
function getWay(value: any): ChosenWay | null {
    if(value === undefined || value === null) return null;
    if(value?.kind === 'unknown') return { kind: 'unknown' };
    if(value?.kind === 'api' && typeof value.apiId === 'string') return { kind: 'api', apiId: value.apiId };
    throw new Error("The way is an api of the sender, or unknown");
}

// Says where an entry that nothing brings yet comes from: the sender gets the same information, with a flow from there.
// A connection of which the way is not chosen yet is given the way first
router.post('/comesFrom', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const target = getEnd(req.body.target);
        if(!target.entryId) throw new Error("Choose the information it is about");
        const { resourceId, dataSection } = getEnd(req.body.source);
        const user = getUser(req);
        const comesFrom = {
            target: { resourceId: target.resourceId, dataSection: target.dataSection, entryId: target.entryId },
            source: { resourceId, dataSection },
            connectionId: typeof req.body.connectionId === 'string' ? req.body.connectionId : null,
            way: getWay(req.body.way)
        };
        const flow = await runInTransaction(() => addComesFrom(user, comesFrom));
        res.status(201).json(flow);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Removes one or more flows, each with what went along in it: { flowIds }
router.post('/remove', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const { flowIds } = req.body;
        if(!Array.isArray(flowIds) || !flowIds.every((id) => typeof id === 'string')) throw new Error("Choose the flows to remove");
        await runInTransaction(() => removeInformationFlows(user, flowIds));
        res.json({ message: "Flows removed" });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Removes all flows from one resource to another: { sourceId, targetId }
router.post('/removeBetween', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const direction = getDirection(req.body);
        await runInTransaction(() => removeFlowsBetween(user, direction));
        res.json({ message: "Flows removed" });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Moves the flow to another connection between the same two resources, an object with everything in it: { connectionId }
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const { connectionId } = req.body;
        if(typeof connectionId !== 'string') throw new Error("Choose a connection");
        const moved = await runInTransaction(() => moveFlowToConnection(user, req.params.id as string, connectionId));
        if(!moved) return res.status(404).json({ error: "This information no longer goes there" });
        res.json(moved);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
