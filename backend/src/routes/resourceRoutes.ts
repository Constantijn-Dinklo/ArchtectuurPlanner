import express, { Router, Response } from "express";
import { AuthenticatedRequest, getUser } from "../middelware";
import {
    addInformation,
    createResource,
    deleteResource,
    getResources,
    moveInformation,
    removeInformation,
    setResourceParent,
    updateResource
} from "../services/resource.service";

// Every type of resource goes through these routes; what a type can do is checked in the resource service
const router: Router = express.Router();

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
router.patch('/:id/parent', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await setResourceParent(getUser(req), req.params.id as string, req.body.parentId ?? null));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
    try {
        const result = await deleteResource(getUser(req), req.params.id as string);
        res.status(result.status).json(result);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// <-- The information in a data section of the resource: { informationField } or { informationObject } -->

router.post('/:id/information/:dataSection/fields', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.status(201).json(await addInformation(getUser(req), req.params.id as string, req.params.dataSection, 'field', req.body.informationField ?? {}));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.post('/:id/information/:dataSection/objects', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.status(201).json(await addInformation(getUser(req), req.params.id as string, req.params.dataSection, 'object', req.body.informationObject ?? {}));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

// Puts an entry in an object in the same data section: { parentEntryId }, or takes it out: { parentEntryId: null }
router.patch('/:id/information/:dataSection/:entryId', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await moveInformation(getUser(req), req.params.id as string, req.params.dataSection, req.params.entryId as string, req.body.parentEntryId ?? null));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id/information/:dataSection/:entryId', async (req: AuthenticatedRequest, res: Response) => {
    try {
        res.json(await removeInformation(getUser(req), req.params.id as string, req.params.dataSection, req.params.entryId as string));
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

export default router;
