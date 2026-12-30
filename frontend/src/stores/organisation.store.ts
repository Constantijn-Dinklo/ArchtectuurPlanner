import { defineStore } from "pinia";
import { ref } from "vue";
import api from "../helpers/axios";
import type { Environment } from "./environment.store";

export type OrganisationRole = 'admin' | 'member';

export interface OrganisationUser {
    id: string;
    email: string;
    organisationRole: OrganisationRole;
    // An inactive user was removed, but can be brought back
    isActive: boolean;
    environments: (Pick<Environment, 'id' | 'name' | 'role'>)[];
}

export interface OrganisationUsers {
    organisationName: string;
    currentUserId: string;
    users: OrganisationUser[];
}

export const useOrganisationStore = defineStore('organisation', () => {
    const organisationUsers = ref<OrganisationUsers | null>(null);

    async function fetchUsers() {
        const res = await api.get<OrganisationUsers>('/org/users');
        organisationUsers.value = res.data;
    }

    async function updateOrganisationRole(userId: string, organisationRole: OrganisationRole) {
        const res = await api.patch<OrganisationUsers>(`/org/users/${userId}/role`, { organisationRole });
        organisationUsers.value = res.data;
    }

    async function updateEnvironmentRole(userId: string, environmentId: string, role: Environment['role']) {
        const res = await api.patch<OrganisationUsers>(`/org/users/${userId}/environments/${environmentId}/role`, { role });
        organisationUsers.value = res.data;
    }

    async function addUser(email: string, password: string) {
        await api.post('/auth/signup', { email, password });
        await fetchUsers();
    }

    async function deactivateUser(userId: string) {
        const res = await api.post<OrganisationUsers>(`/org/users/${userId}/deactivate`);
        organisationUsers.value = res.data;
    }

    async function restoreUser(userId: string) {
        const res = await api.post<OrganisationUsers>(`/org/users/${userId}/restore`);
        organisationUsers.value = res.data;
    }

    async function deleteUser(userId: string) {
        const res = await api.delete<OrganisationUsers>(`/org/users/${userId}`);
        organisationUsers.value = res.data;
    }

    return {
        organisationUsers,
        fetchUsers,
        updateOrganisationRole,
        updateEnvironmentRole,
        addUser,
        deactivateUser,
        restoreUser,
        deleteUser
    };
});
