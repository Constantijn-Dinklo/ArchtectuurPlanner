import express, { Router, Response } from "express";

import { runInTransaction } from "../config/transaction";
import { AuthenticatedRequest, getUser } from "../middelware";
import {
    connectParts,
    createConnection,
    getConnections,
    parseConnectionInput,
    updateConnection
} from "../services/connection.service";
import { deleteConnectionWithFlows, disconnectResources, removeOneConnection } from "../services/informationFlow.service";
import { getDirection } from "./getDirection";

const router: Router = express.Router();

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await getConnections(getUser(req)));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.status(201).json(await createConnection(getUser(req), parseConnectionInput(req.body)));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/connect', async (req: AuthenticatedRequest, res: Response) => {
    try {
        if(typeof req.body.sourceResourceId !== 'string' || typeof req.body.targetResourceId !== 'string') throw new Error("Choose what to connect");
        res.status(201).json(await connectParts(getUser(req), req.body.sourceResourceId, req.body.targetResourceId));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/removeOne', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const { connectionId } = req.body;
        if(typeof connectionId !== 'string') throw new Error("Choose the connection to remove");
        await runInTransaction(() => removeOneConnection(user, connectionId));
        res.json({ message: "Connection removed" });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/disconnect', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const user = getUser(req);
        const direction = getDirection(req.body);
        await runInTransaction(() => disconnectResources(user, direction));
        res.json({ message: "Resources disconnected" });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const updated = await updateConnection(getUser(req), req.params.id as string, {
            kind: req.body.kind,
            apiId: req.body.apiId,
            description: req.body.description
        });
        if(!updated) return res.status(404).json({ error: "Connection not found" });
        res.json(updated);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const deleted = await deleteConnectionWithFlows(getUser(req), req.params.id as string);
        if(!deleted) return res.status(404).json({ error: "Connection not found" });
        res.json(deleted);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
