import { useApiStore } from "../stores/api.store";
import { useEndpointStore } from "../stores/endpoint.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationRelationStore } from "../stores/information/informationRelation.store";
import { useConnectionStore } from "../stores/connection.store";
import { useResourceStore } from "../stores/resources/resource.store";
import type { InformationKind } from "./informationChain.service";
import type { SourceTarget } from "../types/informationField.type";

export interface SourceOption {
    id: string;
    name: string;
    target: SourceTarget;
}

export interface SourceOptionGroup {
    label: string;
    items: SourceOption[];
}

// The Data catalogue page and the information chains work on all information and everything it passes through. The canvas
// loads most of that, but only for its level of detail and only once it has been opened, so they load everything they need
export function useDataCatalogueService() {
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationRelationStore = useInformationRelationStore();
    const endpointStore = useEndpointStore();
    const resourceStore = useResourceStore();
    const apiStore = useApiStore();
    const connectionStore = useConnectionStore();

    async function fetchDataCatalogue() {
        await Promise.all([
            informationFieldStore.fetchInformationFields(),
            informationObjectStore.fetchInformationObjects(),
            informationRelationStore.fetchInformationRelations(),
            endpointStore.fetchEndpoints(),
            resourceStore.fetchResources(),
            apiStore.fetchApis(),
            connectionStore.fetchConnections()
        ]);
    }

    // Only what information lives in can be a source. Tables and files show what they are part of,
    // as they often share a name with those of another database or file location
    function getSourceOptions(): SourceOptionGroup[] {
        const toResourceOption = (id: string, name: string): SourceOption => ({ id, name, target: { resourceId: id } });
        const getParentName = (id: string | null) => resourceStore.getResource(id)?.name ?? 'Unknown resource';

        return [
            {
                label: 'Applications',
                items: resourceStore.getByType('application').map(application => toResourceOption(application.id, application.name))
            },
            {
                label: 'Externals',
                items: resourceStore.getByType('external').map(external => toResourceOption(external.id, external.name))
            },
            {
                label: 'Tables',
                items: resourceStore.getByType('table').map(table => toResourceOption(table.id, `${getParentName(table.parentId)} › ${table.name}`))
            },
            {
                label: 'Files',
                items: resourceStore.getByType('file')
                    .map(file => ({
                        id: file.id,
                        name: `${getParentName(file.parentId)} › ${file.name}`,
                        target: { resourceId: file.parentId ?? file.id, componentId: file.id }
                    }))
            }
        ]
            .map(group => ({ ...group, items: group.items.sort((a, b) => a.name.localeCompare(b.name)) }))
            .filter(group => group.items.length);
    }

    // The source also gets the information, so what that place holds is fetched again
    async function setSource(kind: InformationKind, id: string, target: SourceTarget | null) {
        const { source } = kind === 'field'
            ? await informationFieldStore.setSource(id, target)
            : await informationObjectStore.setSource(id, target);

        if (source) await resourceStore.fetchResources();
    }

    return { fetchDataCatalogue, getSourceOptions, setSource };
}
