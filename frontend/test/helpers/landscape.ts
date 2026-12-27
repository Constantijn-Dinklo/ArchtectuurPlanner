import { createPinia, setActivePinia } from 'pinia';
import ToastService from 'primevue/toastservice';
import { createApp } from 'vue';

import { useApiStore } from '../../src/stores/api.store';
import { useConnectionStore } from '../../src/stores/connection.store';
import { useInformationFieldStore } from '../../src/stores/information/informationField.store';
import { useInformationFlowStore } from '../../src/stores/information/informationFlow.store';
import { useInformationObjectStore } from '../../src/stores/information/informationObject.store';
import { useResourceStore } from '../../src/stores/resources/resource.store';
import { getDataSectionNames, type DataSection, type Entry, type Kind, type ResourceType } from '../../src/types/resource.type';

// Information as the stores know it: a field or an object
interface Information {
    kind: Kind;
    id: string;
}

// Fresh stores, filled directly with what the backend would have sent. Every test makes its own landscape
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
    // Where each entry was put, so a flow only needs its two entries
    const places = new Map<string, { resourceId: string, dataSection: DataSection }>();

    function toEntry({ kind, id }: Information, parent?: Entry): Entry {
        return { entryId: newId('entry'), kind, informationId: id, parentEntryId: parent?.entryId ?? null };
    }

    // Returns the id of the resource
    function addResource(type: ResourceType, name: string, parentId: string | null = null) {
        const information = Object.fromEntries(getDataSectionNames(type).map(dataSection => [dataSection, []]));
        return resourceStore.setResource({ id: newId(name), type, name, description: '', parentId, information }).id;
    }

    // source: the id of the resource the information originates from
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

    // Puts the information in a data section, in an object there when a parent is given
    function put(resourceId: string, dataSection: DataSection, information: Information, parent?: Entry): Entry {
        const entry = toEntry(information, parent);
        resourceStore.getResource(resourceId)!.information[dataSection]!.push(entry);
        places.set(entry.entryId, { resourceId, dataSection });
        return entry;
    }

    // Returns the id of the api. What it carries is loose in it
    function addApi(ownerId: string, carried: Information[]) {
        const id = newId('api');
        apiStore.apis.push({ id, ownerId, url: `/${id}`, hasAuthentication: false, information: carried.map(information => toEntry(information)) });
        return id;
    }

    // Adds something to what the api carries, in an object there when a parent is given
    function putInApi(apiId: string, information: Information, parent?: Entry): Entry {
        const entry = toEntry(information, parent);
        apiStore.getApi(apiId)!.information.push(entry);
        return entry;
    }

    function addConnection(sourceId: string, targetId: string, way: { kind: 'api', apiId: string } | { kind: 'manual' | 'unknown' }) {
        const toEnd = (id: string) => ({ id, type: resourceStore.getResource(id)!.type });
        const base = { id: newId('connection'), source: toEnd(sourceId), target: toEnd(targetId), description: '' };
        connectionStore.connections.push({ ...base, ...way });
        return base.id;
    }

    // Returns the id of the connection. It goes through the api when one is given, otherwise by hand
    function connect(sourceId: string, targetId: string, apiId?: string) {
        return addConnection(sourceId, targetId, apiId ? { kind: 'api', apiId } : { kind: 'manual' });
    }

    // Something gets there, but nobody knows yet how. Returns the id of the connection
    function connectUnknown(sourceId: string, targetId: string) {
        return addConnection(sourceId, targetId, { kind: 'unknown' });
    }

    function send(from: Entry, to: Entry, connectionId: string | null = null) {
        informationFlowStore.flows.push({
            id: newId('flow'),
            kind: from.kind,
            informationId: from.informationId,
            source: { ...places.get(from.entryId)!, entryId: from.entryId },
            target: { ...places.get(to.entryId)!, entryId: to.entryId },
            connectionId
        });
    }

    return { addResource, addField, addObject, put, addApi, putInApi, connect, connectUnknown, send };
}
