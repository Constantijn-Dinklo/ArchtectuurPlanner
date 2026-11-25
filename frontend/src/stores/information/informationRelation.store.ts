import { defineStore } from "pinia";
import { computed, ref } from "vue";

import api from "../../helpers/axios";
import { mergeById, shareRequest } from "../../helpers/mergeById";
import type { PartType } from "../../types/connection.types";
import { refreshAfterChange } from "../../services/refresh";

// One piece of information moving from a source to a target, through one connection. Only a relation inside one
// resource (from its input to its output) has no connection
export interface ResourceRelation {
    id: string;
    sourceResourceId: string;
    sourceResourceType: PartType;
    targetResourceId: string;
    targetResourceType: PartType;

    connectionId: string | null;
}

export interface ResourceFieldRelation extends ResourceRelation {
    informationFieldId: string;
}

export interface ResourceObjectRelation extends ResourceRelation {
    informationObjectId: string;
}

export interface RelationToAdd {
    kind: 'field' | 'object';
    informationId: string;
    sourceResourceId: string;
    targetResourceId: string;
    connectionId?: string | null;
}

interface GetInformationRelationsResponse {
    fieldRelations: ResourceFieldRelation[];
    objectRelations: ResourceObjectRelation[];
}

export const useInformationRelationStore = defineStore('informationRelation', () => {
    const fieldRelations = ref<ResourceFieldRelation[]>([]);
    const objectRelations = ref<ResourceObjectRelation[]>([]);

    const fetchInformationRelations = shareRequest(async () => {
        const res = await api.get<GetInformationRelationsResponse>('/informationRelations');
        fieldRelations.value = mergeById(fieldRelations.value, res.data.fieldRelations);
        objectRelations.value = mergeById(objectRelations.value, res.data.objectRelations);
    });

    const relations = computed<(ResourceFieldRelation | ResourceObjectRelation)[]>(() => [...fieldRelations.value, ...objectRelations.value]);

    // Built once per change of the relations, so a lookup never walks all relations
    function indexBy(key: (relation: ResourceFieldRelation | ResourceObjectRelation) => string | null) {
        return computed(() => {
            const map = new Map<string, (ResourceFieldRelation | ResourceObjectRelation)[]>();
            for (const relation of relations.value) {
                const id = key(relation);
                if (!id) continue;
                const list = map.get(id);
                if (list) list.push(relation);
                else map.set(id, [relation]);
            }
            return map;
        });
    }
    const byTarget = indexBy(relation => relation.targetResourceId);
    const bySource = indexBy(relation => relation.sourceResourceId);
    const byConnection = indexBy(relation => relation.connectionId);

    function getRelationsInto(resourceId: string) {
        return byTarget.value.get(resourceId) ?? [];
    }

    function getRelationsOutOf(resourceId: string) {
        return bySource.value.get(resourceId) ?? [];
    }

    function getConnectionRelations(connectionId: string) {
        return byConnection.value.get(connectionId) ?? [];
    }

    // Moves the relation to another connection between the same two resources
    async function setRelationConnection(kind: 'field' | 'object', relationId: string, connectionId: string) {
        const res = await api.patch<ResourceRelation>(`/informationRelations/${kind === 'field' ? 'fields' : 'objects'}/${relationId}`, { connectionId });
        const relations: ResourceRelation[] = kind === 'field' ? fieldRelations.value : objectRelations.value;
        const relation = relations.find(existing => existing.id === relationId);
        if(relation) Object.assign(relation, res.data);
    }

    // Adding or removing a relation by hand also changes the receiver (the inputs of an application, the columns of
    // a table, what an external element receives) and can make a connection: refreshAfterChange reloads those
    // Information one resource receives from another. Without a connection it goes through one between the two
    async function addRelation(relation: RelationToAdd) {
        await api.post('/informationRelations', relation);
        await refreshAfterChange();
    }

    async function removeRelations(relations: { kind: 'field' | 'object', id: string }[]) {
        try {
            for (const relation of relations) {
                await api.delete(`/informationRelations/${relation.kind === 'field' ? 'fields' : 'objects'}/${relation.id}`);
            }
        }
        finally {
            await refreshAfterChange();
        }
    }

    return { fieldRelations, objectRelations, relations, getRelationsInto, getRelationsOutOf, getConnectionRelations, fetchInformationRelations, setRelationConnection, addRelation, removeRelations };
});
