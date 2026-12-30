import { UserJwtPayload } from "../middelware";
import InformationField from "../models/information/informationField.model";


export async function createInformationField(user: UserJwtPayload, fieldName: string) {
    const newInformationField = await new InformationField({
        environmentId: user.environmentId,
        fieldName: fieldName
    });
    await newInformationField.save();
    return newInformationField;
}