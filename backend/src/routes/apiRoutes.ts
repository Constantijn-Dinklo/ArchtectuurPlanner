import express, { Router, Response } from "express";
import Api from "../models/api.model";
import { AuthenticatedRequest, getUser } from "../middelware";
import { getApiConnections } from "../services/connection.service";
import { addApiInformation, removeApiInformation } from "../services/api.service";
import { KINDS } from "../types/information.type";
import { pickFields } from "./pickFields";

const router: Router = express.Router();

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);
    
    try {
        const apis = await Api.find({
            environmentId: user.environmentId
        });
        res.json(apis);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);
    
    try {
        const apiBody = {
            environmentId: user.environmentId,
            url: req.body.url,
            applicationId: req.body.applicationId,
            hasAuthentication: false
        }

        const api = new Api(apiBody);
        await api.save();

        res.status(201).json(api);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const updated = await Api.findOneAndUpdate(
            {
                _id: req.params.id,
                environmentId: user.environmentId
            },
            { $set: pickFields(req.body, ['url', 'hasAuthentication']) },
            { returnDocument: 'after'}
        );        
        res.status(201).json(updated);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// <-- Information sent through the api -->
// parentEntryId: the object in the api it goes in; without it, it is on its own. leaveOut: entries of the owner in it that
// are not added
router.post('/:id/information', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const { kind, informationId, parentEntryId, leaveOut } = req.body;
        if(!KINDS.includes(kind)) throw new Error("Unknown kind of information");
        if(typeof informationId !== 'string') throw new Error(`Choose the ${kind}`);
        res.status(201).json(await addApiInformation(getUser(req), req.params.id as string, kind, informationId, typeof parentEntryId === 'string' ? parentEntryId : null,
            Array.isArray(leaveOut) ? leaveOut.filter((id: unknown): id is string => typeof id === 'string') : []));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id/information/:entryId', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await removeApiInformation(getUser(req), req.params.id as string, req.params.entryId as string));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const apiConnections = await getApiConnections(user, req.params.id as string);
        if(apiConnections.length > 0){
            res.status(409).json({
                success: false,
                message: "Cannot delete API because a connection still goes through it",
                dependencies: {
                    connections: apiConnections.map(connection => ({ id: connection.id }))
                }
            });
            return;
        }

        const deleted = await Api.findOneAndDelete(
            {
                _id: req.params.id,
                environmentId: user.environmentId
            },
            { returnDocument: 'after'}
        );
        res.json(deleted);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;