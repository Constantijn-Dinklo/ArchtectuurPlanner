import express, { Router, Response } from "express";

import { AuthenticatedRequest, getUser } from "../middelware";
import InformationObject from "../models/information/informationObject.models";
import { addInformationFieldToInformationObject, deleteInformationFieldFromInformationObject } from "../services/resourceObject.service";
import { putFieldBackInDataSection, takeFieldOutOfDataSection } from "../services/resource.service";
import { removeApiFlowsOfInformationObject } from "../services/api.service";
import { setInformationObjectSource, setInformationObjectSourceMethod } from "../services/informationSource.service";
import { deleteInformation, getInformationUsage } from "../services/informationUsage.service";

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

router.post('/:id/informationFields', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const { informationField, fromResource } = req.body;
        const result = await addInformationFieldToInformationObject(user, req.params.id as string, informationField);

        // The field was moved out of a data section of a resource, into an object in that data section. An api of the resource keeps
        // sending the field when it moved into an object it sends on
        if(fromResource && "informationFieldId" in informationField){
            const resource = await takeFieldOutOfDataSection(user, fromResource.resourceId, fromResource.dataSection, informationField.informationFieldId, req.params.id as string);
            return res.status(201).json({ ...result, resource });
        }
        res.status(201).json(result);
    }
    catch(err: any) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/:id/informationFields/:informationFieldId', async (req: AuthenticatedRequest, res: Response) => {
    const user = getUser(req);

    try {
        const informationFieldId = req.params.informationFieldId as string;
        const { resourceId, dataSection } = req.query;
        const result = await deleteInformationFieldFromInformationObject(user, req.params.id as string, informationFieldId);

        // The field is moved back into the data section of the resource itself
        if(resourceId){
            const resource = await putFieldBackInDataSection(user, resourceId as string, dataSection as any, informationFieldId, req.params.id as string);
            await removeApiFlowsOfInformationObject(user, req.params.id as string);
            return res.status(200).json({ ...result, resource });
        }
        // An api that carries the object no longer carries the field, unless it also carries the field itself
        await removeApiFlowsOfInformationObject(user, req.params.id as string);
        res.status(200).json(result);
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
