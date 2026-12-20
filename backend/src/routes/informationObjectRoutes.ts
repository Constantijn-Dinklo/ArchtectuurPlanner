import express, { Router, Response } from "express";

import { AuthenticatedRequest, getUser } from "../middelware";
import InformationObject from "../models/information/informationObject.models";
import { addObjectChild } from "../services/resourceObject.service";
import { removeObjectChild } from "../services/resource.service";
import { removeApiFlowsOfInformationObject } from "../services/api.service";
import { setInformationObjectSource, setInformationObjectSourceMethod } from "../services/informationSource.service";
import { deleteInformation, getInformationUsage } from "../services/informationUsage.service";
import { KINDS } from "../types/information.type";

const router: Router = express.Router();

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        res.json(await InformationObject.find({ environmentId: user.environmentId }));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Puts something in the definition of the object: { kind, id } for an existing field or object, { kind, name } for a new
// one. It is not added to the places the object is
router.post('/:id/children', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const { kind, id, name } = req.body;
        if(!KINDS.includes(kind)) throw new Error("Unknown kind of information");
        res.status(201).json(await addObjectChild(getUser(req), req.params.id as string, typeof id === 'string' ? { kind, id } : { kind, name }));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id/children/:childId', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const result = await removeObjectChild(user, req.params.id as string, req.params.childId as string);
        // An api that carries the object no longer carries it, unless it also carries it on its own
        await removeApiFlowsOfInformationObject(user, req.params.id as string);
        res.json(result);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// What still uses the object: it can only be deleted when nothing does
router.get('/:id/usage', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json({ usage: await getInformationUsage(getUser(req), 'object', req.params.id as string) });
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await deleteInformation(getUser(req), 'object', req.params.id as string));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Sets the source of the object: the resource or file it originates from, which also gets the object.
// { resourceId: null } removes the source
router.patch('/:id/source', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const { resourceId, componentId } = req.body;
        const informationObject = await setInformationObjectSource(user, req.params.id as string, resourceId ? { resourceId, componentId } : null);
        res.json(informationObject);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Sets how the object comes into being at its source. { sourceMethod: null } removes the method
router.patch('/:id/sourceMethod', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const informationObject = await setInformationObjectSourceMethod(user, req.params.id as string, req.body.sourceMethod ?? null);
        res.json(informationObject);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
