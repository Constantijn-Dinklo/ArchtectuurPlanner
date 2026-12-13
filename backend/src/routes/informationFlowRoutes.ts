import express, { Router, Response } from "express";

import { AuthenticatedRequest, getUser } from "../middelware";
import FieldFlow from "../models/information/fieldFlow.model";
import ObjectFlow from "../models/information/objectFlow.model";
import { addInformationFlow, removeInformationFlow, setFlowConnection } from "../services/informationFlow.service";
import { keepExternalSourceFlowsInSync } from "../services/externalSourceFlow.service";
import { DATA_SECTION_NAMES, DataSection } from "../types/resource.type";

const router: Router = express.Router();

function getKind(value: unknown) {
    if(value !== 'field' && value !== 'object') throw new Error("Unknown kind of information");
    return value;
}

// One end of a flow in a request: { resourceId, dataSection }, both always given
function getEnd(value: any) {
    if(!value || typeof value.resourceId !== 'string') throw new Error("Choose both ends of the flow");
    if(!DATA_SECTION_NAMES.includes(value.dataSection)) throw new Error("Choose the data section of both ends of the flow");
    return { resourceId: value.resourceId, dataSection: value.dataSection as DataSection };
}

// The kind in a path: 'fields' or 'objects'
function getPathKind(value: unknown) {
    return getKind(value === 'fields' ? 'field' : value === 'objects' ? 'object' : undefined);
}

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const fieldFlows = await FieldFlow.find({
            environmentId: user.environmentId
        });
        const objectFlows = await ObjectFlow.find({
            environmentId: user.environmentId
        });
        res.json({ fieldFlows, objectFlows });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// What a resource receives from or sends to another resource, added by hand. The receiver gets the information as well
router.post('/', keepExternalSourceFlowsInSync, async (req: AuthenticatedRequest, res: Response) => {
    try {
        const flow = await addInformationFlow(getUser(req), {
            kind: getKind(req.body.kind),
            informationId: req.body.informationId,
            source: getEnd(req.body.source),
            target: getEnd(req.body.target),
            connectionId: req.body.connectionId ?? null
        });
        res.status(201).json(flow);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Moves the flow to another connection between the same two resources
router.patch('/:kind/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        if(typeof req.body.connectionId !== 'string') throw new Error("Choose a connection");
        const updated = await setFlowConnection(getUser(req), getPathKind(req.params.kind), req.params.id as string, req.body.connectionId);
        if(!updated) return res.status(404).json({ error: "Flow not found" });
        res.json(updated);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:kind/:id', keepExternalSourceFlowsInSync, async (req: AuthenticatedRequest, res: Response) => {
    try {
        const result = await removeInformationFlow(getUser(req), getPathKind(req.params.kind), req.params.id as string);
        if(result.status !== 200) return res.status(result.status).json({ error: result.message });
        res.json({ message: result.message });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
