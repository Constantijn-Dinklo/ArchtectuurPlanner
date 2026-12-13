import express, { Router, Response } from "express";
import { AuthenticatedRequest, getUser } from "../middelware";
import {
    addInformation,
    createResource,
    deleteResource,
    getResources,
    removeInformation,
    setResourceParent,
    updateResource
} from "../services/resource.service";
import { keepExternalSourceFlowsInSync } from "../services/externalSourceFlow.service";

// Every type of resource goes through these routes; what a type can do is checked in the resource service.
// The flows from external elements are synced after the changes that can change them: moving a resource (what is
// reached through a parent), deleting one (its connections go with it) and changing what it holds. A new resource and
// its own fields (a name, a version) cannot, so they skip the sync and answer at once
const router: Router = express.Router();
const syncsExternalSources = keepExternalSourceFlowsInSync;

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await getResources(getUser(req)));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// { type, name, parentId?, viewId?, ...the fields of the type }
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.status(201).json(await createResource(getUser(req), req.body));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await updateResource(getUser(req), req.params.id as string, req.body));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Moves the resource into another one: { parentId }, or out of it: { parentId: null }
router.patch('/:id/parent', syncsExternalSources, async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await setResourceParent(getUser(req), req.params.id as string, req.body.parentId ?? null));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id', syncsExternalSources, async (req: AuthenticatedRequest, res: Response) => {
    try {
        const result = await deleteResource(getUser(req), req.params.id as string);
        res.status(result.status).json(result);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// <-- The information in a data section of the resource: { informationField } or { informationObject } -->

router.post('/:id/information/:dataSection/fields', syncsExternalSources, async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.status(201).json(await addInformation(getUser(req), req.params.id as string, req.params.dataSection, 'field', req.body.informationField ?? {}));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id/information/:dataSection/fields/:informationId', syncsExternalSources, async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await removeInformation(getUser(req), req.params.id as string, req.params.dataSection, 'field', req.params.informationId as string));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/:id/information/:dataSection/objects', syncsExternalSources, async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.status(201).json(await addInformation(getUser(req), req.params.id as string, req.params.dataSection, 'object', req.body.informationObject ?? {}));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id/information/:dataSection/objects/:informationId', syncsExternalSources, async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await removeInformation(getUser(req), req.params.id as string, req.params.dataSection, 'object', req.params.informationId as string));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
