import { useDatabaseStore } from "../../stores/resources/database.store";
import { useTableStore, type Table } from "../../stores/resources/table.store";

export function useDatabaseService() {
    const databaseStore = useDatabaseStore();
    const tableStore = useTableStore();

    async function createDatabase(name: string) {
        await databaseStore.createDatabase(name);
    }

    // Its tables are inside it and go with it
    async function deleteDatabase(databaseId: string) {
        await databaseStore.deleteDatabase(databaseId);
    }

    function getDatabaseTables(databaseId: string): Table[]{
        return tableStore.tables.filter((table) => table.databaseId === databaseId);
    }

    return { createDatabase, deleteDatabase, getDatabaseTables }
}
