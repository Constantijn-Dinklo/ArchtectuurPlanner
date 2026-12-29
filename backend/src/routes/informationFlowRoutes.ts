import express, { Router, Response } from "express";

import { runInTransaction } from "../config/transaction";
import { AuthenticatedRequest, getUser } from "../middelware";
import InformationFlow from "../models/information/informationFlow.model";
import { addComesFrom, addInformationFlow, removeFlowsBetween, removeInformationFlow, removeInformationFlows, setFlowConnection, ChosenWay } from "../services/informationFlow.service";
import { Kind, KINDS } from "../types/information.type";
import { DATA_SECTION_NAMES, DataSection } from "../types/resource.type";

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

// Removes several flows, each with what went along in it: { flowIds }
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
        const { sourceId, targetId } = req.body;
        if(typeof sourceId !== 'string' || typeof targetId !== 'string') throw new Error("Choose both resources");
        await runInTransaction(() => removeFlowsBetween(user, { sourceId, targetId }));
        res.json({ message: "Flows removed" });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Moves the flow to another connection between the same two resources
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        if(typeof req.body.connectionId !== 'string') throw new Error("Choose a connection");
        const updated = await setFlowConnection(getUser(req), req.params.id as string, req.body.connectionId);
        if(!updated) return res.status(404).json({ error: "Flow not found" });
        res.json(updated);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const result = await removeInformationFlow(getUser(req), req.params.id as string);
        if(result.status !== 200) return res.status(result.status).json({ error: result.message });
        res.json({ message: result.message });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
