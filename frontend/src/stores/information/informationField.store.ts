import { defineStore } from "pinia";
import { ref } from "vue";

import api from "../../helpers/axios";
import type { InformationField, SourceMethod, SourceTarget } from "../../types/informationField.type";


export const useInformationFieldStore = defineStore('informationField', () => {
    const informationFields = ref<Map<string, InformationField>>(new Map());

    function setInformationFields(fields: InformationField[]) {
        fields.forEach(field => {
            const known = informationFields.value.get(field.id);
            if (!known || JSON.stringify(known) !== JSON.stringify(field)) informationFields.value.set(field.id, field);
        });
    }

    function getInformationField(id: string) {
        return informationFields.value.get(id);
    }

    async function fetchInformationFields() {
        const res = await api.get<InformationField[]>('/informationFields');
        setInformationFields(res.data);
    }

    async function setSource(id: string, target: SourceTarget | null) {
        const res = await api.patch<InformationField>(`/informationFields/${id}/source`, target ?? { resourceId: null });
        informationFields.value.set(id, res.data);
        return res.data;
    }

    async function setSourceMethod(id: string, sourceMethod: SourceMethod | null) {
        const res = await api.patch<InformationField>(`/informationFields/${id}/sourceMethod`, { sourceMethod });
        informationFields.value.set(id, res.data);
    }

    async function fetchUsage(id: string) {
        const res = await api.get<{ usage: string[] }>(`/informationFields/${id}/usage`);
        return res.data.usage;
    }

    async function deleteInformationField(id: string) {
        await api.delete(`/informationFields/${id}`);
        informationFields.value.delete(id);
    }

    return { informationFields, setInformationFields, getInformationField, fetchInformationFields, setSource, setSourceMethod, fetchUsage, deleteInformationField };

});