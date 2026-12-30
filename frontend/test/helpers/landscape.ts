import { createPinia, setActivePinia } from 'pinia';
import ToastService from 'primevue/toastservice';
import { createApp } from 'vue';

import { useApiStore } from '../../src/stores/api.store';
import { useConnectionStore } from '../../src/stores/connection.store';
import { useInformationFieldStore } from '../../src/stores/information/informationField.store';
import { useInformationFlowStore } from '../../src/stores/information/informationFlow.store';
import { useInformationObjectStore } from '../../src/stores/information/informationObject.store';
import { useResourceStore } from '../../src/stores/resources/resource.store';
import { getDataSectionNames, type DataSection, type DataSectionRef, type Entry, type Kind, type ResourceType } from '../../src/types/resource.type';

interface Information {
    kind: Kind;
    id: string;
}

export function createLandscape() {
    const pinia = createPinia();
    // The stores show messages through the toast service, which needs an app. It is never mounted
    createApp({}).use(pinia).use(ToastService);
    setActivePinia(pinia);

    const resourceStore = useResourceStore();
    const informationFlowStore = useInformationFlowStore();
    const connectionStore = useConnectionStore();
    const apiStore = useApiStore();

    let lastId = 0;
    const newId = (name: string) => `${name}-${++lastId}`;
    const places = new Map<string, DataSectionRef>();

    function toEntry({ kind, id }: Information, parent?: Entry): Entry {
        return { entryId: newId('entry'), kind, informationId: id, parentEntryId: parent?.entryId ?? null };
    }

    function addResource(type: ResourceType, name: string, parentId: string | null = null) {
        const information = Object.fromEntries(getDataSectionNames(type).map(dataSection => [dataSection, []]));
        return resourceStore.setResource({ id: newId(name), type, name, description: '', parentId, information }).id;
    }

    function addField(fieldName: string, source?: string): Information {
        const id = newId(fieldName);
        useInformationFieldStore().setInformationFields([
            { id, fieldName, source: source ? { resourceId: source } : null, sourceMethod: null }
        ]);
        return { kind: 'field', id };
    }

    function addObject(objectName: string, children: Information[], source?: string): Information {
        const id = newId(objectName);
        useInformationObjectStore().setInformationObjects([
            { id, objectName, children, source: source ? { resourceId: source } : null, sourceMethod: null }
        ]);
        return { kind: 'object', id };
    }

    function put(resourceId: string, dataSection: DataSection, information: Information, parent?: Entry): Entry {
        const entry = toEntry(information, parent);
        resourceStore.getResource(resourceId)!.information[dataSection]!.push(entry);
        places.set(entry.entryId, { resourceId, dataSection });
        return entry;
    }

    function addApi(ownerId: string, carried: Information[]) {
        const id = newId('api');
        apiStore.apis.push({ id, ownerId, url: `/${id}`, hasAuthentication: false, information: carried.map(information => toEntry(information)) });
        return id;
    }

    function putInApi(apiId: string, information: Information, parent?: Entry): Entry {
        const entry = toEntry(information, parent);
        apiStore.getApi(apiId)!.information.push(entry);
        return entry;
    }

    function addConnection(sourceResourceId: string, targetResourceId: string, kind: { kind: 'api', apiId: string } | { kind: 'manual' | 'unknown' }) {
        const toEnd = (id: string) => ({ id, type: resourceStore.getResource(id)!.type });
        const base = { id: newId('connection'), sourceResource: toEnd(sourceResourceId), targetResource: toEnd(targetResourceId), description: '' };
        connectionStore.connections.push({ ...base, ...kind });
        return base.id;
    }

    function connect(sourceResourceId: string, targetResourceId: string, apiId?: string) {
        return addConnection(sourceResourceId, targetResourceId, apiId ? { kind: 'api', apiId } : { kind: 'manual' });
    }

    function connectUnknown(sourceResourceId: string, targetResourceId: string) {
        return addConnection(sourceResourceId, targetResourceId, { kind: 'unknown' });
    }

    function send(from: Entry, to: Entry, connectionId: string | null = null) {
        informationFlowStore.flows.push({
            id: newId('flow'),
            kind: from.kind,
            informationId: from.informationId,
            sourceInformationSection: { ...places.get(from.entryId)!, entryId: from.entryId },
            targetInformationSection: { ...places.get(to.entryId)!, entryId: to.entryId },
            connectionId
        });
    }

    return { addResource, addField, addObject, put, addApi, putInApi, connect, connectUnknown, send };
}
