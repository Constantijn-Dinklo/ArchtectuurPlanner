import { UserJwtPayload } from "../middelware";
import InformationField from "../models/information/informationField.model";


export async function createInformationField(user: UserJwtPayload, fieldName: string) {
    //Create new information field since
    const newInformationField = await new InformationField({
        environmentId: user.environmentId,
        fieldName: fieldName
    });
    newInformationField.save();
    return newInformationField;
}