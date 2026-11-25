import { defineStore } from "pinia";
import { computed } from "vue";

import type { BaseResource } from "../../types/resource.type";
import { useResourceStore } from "./resource.store";

export interface Database extends BaseResource {
    type: 'database';
    engine?: string;
}

// SQL and NoSQL are for a database of which the exact engine is not known
export const DATABASE_ENGINES: { label: string, engines: string[] }[] = [
    { label: 'Relational', engines: ['PostgreSQL', 'MySQL', 'MariaDB', 'SQL Server', 'Oracle', 'SQLite', 'IBM Db2'] },
    { label: 'NoSQL', engines: ['MongoDB', 'Redis', 'Cassandra', 'DynamoDB', 'Cosmos DB', 'Elasticsearch', 'Neo4j'] },
    { label: 'Data warehouse', engines: ['Snowflake', 'BigQuery', 'Redshift'] },
    { label: 'General', engines: ['SQL', 'NoSQL'] }
];

// The databases among the resources
export const useDatabaseStore = defineStore('database', () => {
    const resourceStore = useResourceStore();

    const databases = computed<Database[]>(() => resourceStore.resources
        .filter(resource => resource.type === 'database')
        .map(resource => ({ id: resource.id, name: resource.name, type: 'database', engine: resource.engine }))
    );

    function fetchDatabases() {
        return resourceStore.fetchResources();
    }

    function createDatabase(name: string) {
        return resourceStore.createResource('database', name);
    }

    function updateDatabase(id: string, patch: Partial<Pick<Database, 'name' | 'engine'>>) {
        return resourceStore.updateResource(id, patch);
    }

    // Its tables go with it
    function deleteDatabase(id: string) {
        return resourceStore.deleteResource(id);
    }

    return { databases, fetchDatabases, createDatabase, updateDatabase, deleteDatabase }
})
