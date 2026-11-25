import { useFileLocationStore } from "../../stores/resources/fileLocation.store";

export function useFileLocationService() {
    const fileLocationStore = useFileLocationStore();

    async function createFileLocation(name: string) {
        await fileLocationStore.createFileLocation(name);
    }

    async function deleteFileLocation(fileLocationId: string) {
        await fileLocationStore.deleteFileLocation(fileLocationId);
    }

    return { createFileLocation, deleteFileLocation }
}
