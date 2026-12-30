import express, { Router, Response } from "express";

import { runInTransaction } from "../config/transaction";
import { AuthenticatedRequest, getUser } from "../middelware";
import InformationFlow from "../models/information/informationFlow.model";
import { addComesFrom, moveFlowToConnection, removeFlowsBetween, removeInformationFlows, sendPicks, ChosenKind, PickToSend } from "../services/informationFlow.service";
import { Kind, KINDS } from "../types/information.type";
import { DATA_SECTION_NAMES, DataSection } from "../types/resource.type";
import { getDirection } from "./getDirection";

const router: Router = express.Router();

function getKind(value: unknown) {
    if(!KINDS.includes(value as Kind)) throw new Error("Unknown kind of information");
    return value as Kind;
}

function getEnd(value: any) {
    if(!value || typeof value.resourceId !== 'string') throw new Error("Choose both ends of the flow");
    if(!DATA_SECTION_NAMES.includes(value.dataSection)) throw new Error("Choose the data section of both ends of the flow");
    return {
        resourceId: value.resourceId,
        dataSection: value.dataSection as DataSection,
        entryId: typeof value.entryId === 'string' ? value.entryId : undefined
    };
}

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

function getPick(value: any): PickToSend {
    const type = value?.type;
    if(type !== 'send' && type !== 'linkAgain' && type !== 'comesFrom') throw new Error("Unknown kind of pick");
    if(typeof value.informationId !== 'string' || typeof value.entryId !== 'string') throw new Error("Choose the information to send");
    const picked = { kind: getKind(value.kind), informationId: value.informationId, entryId: value.entryId };
    if(type !== 'send') return { type, ...picked };
    return {
        type,
        ...picked,
        parentEntryId: typeof value.parentEntryId === 'string' ? value.parentEntryId : null,
        leaveOut: getLeaveOut(value.leaveOut)
    };
}

router.post('/sendPicks', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const { connectionId, picks } = req.body;
        if(!Array.isArray(picks) || !picks.length) throw new Error("Choose the information to send");
        const sourceInformationSection = getEnd(req.body.sourceInformationSection);
        const targetInformationSection = getEnd(req.body.targetInformationSection);
        const toSend = {
            sourceInformationSection: { resourceId: sourceInformationSection.resourceId, dataSection: sourceInformationSection.dataSection },
            targetInformationSection: { resourceId: targetInformationSection.resourceId, dataSection: targetInformationSection.dataSection },
            connectionId: typeof connectionId === 'string' ? connectionId : null,
            picks: picks.map(getPick)
        };
        res.status(201).json(await runInTransaction(() => sendPicks(user, toSend)));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

function getChosenKind(value: any): ChosenKind | null {
    if(value === undefined || value === null) return null;
    if(value?.kind === 'unknown') return { kind: 'unknown' };
    if(value?.kind === 'api' && typeof value.apiId === 'string') return { kind: 'api', apiId: value.apiId };
    throw new Error("Choose an api of the sender, or unknown");
}

router.post('/comesFrom', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const targetInformationSection = getEnd(req.body.targetInformationSection);
        if(!targetInformationSection.entryId) throw new Error("Choose the information it is about");
        const { resourceId, dataSection } = getEnd(req.body.sourceInformationSection);
        const user = getUser(req);
        const comesFrom = {
            targetInformationSection: { resourceId: targetInformationSection.resourceId, dataSection: targetInformationSection.dataSection, entryId: targetInformationSection.entryId },
            sourceInformationSection: { resourceId, dataSection },
            connectionId: typeof req.body.connectionId === 'string' ? req.body.connectionId : null,
            chosenKind: getChosenKind(req.body.chosenKind)
        };
        const flow = await runInTransaction(() => addComesFrom(user, comesFrom));
        res.status(201).json(flow);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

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
