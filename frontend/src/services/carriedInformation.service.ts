import { useApiStore, type Api } from "../stores/api.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useConnectionStore } from "../stores/connection.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { useFlowItemsService } from "./flowItems.service";
import { findByPath, getSendingDataSections, type Entry, type InformationPath, type Kind } from "../types/resource.type";

// Something the owner of an api has in an object, that the api does not carry in that object
export interface NotInApi {
    kind: Kind;
    informationId: string;
    name: string;
}

// What an api says goes through it: entries of its own, with in an object the parts of it the api carries. They only
// change by hand, so they can differ from what its owner sends on now. The same rules as the backend (api.service)
export function useCarriedInformationService() {
    const apiStore = useApiStore();
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();
    const informationFlowStore = useInformationFlowStore();
    const { getFlowPath } = useFlowItemsService();

    // What is directly in an object in the api; null for what it carries on its own. Objects first
    function getEntriesIn(api: Api, parentEntryId: string | null): Entry[] {
        return api.information
            .filter(entry => entry.parentEntryId === parentEntryId)
            .sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'));
    }

    function getPathOf(api: Api, entry: Entry): InformationPath {
        const parent = api.information.find(candidate => candidate.entryId === entry.parentEntryId);
        return [...parent ? getPathOf(api, parent) : [], { kind: entry.kind, informationId: entry.informationId }];
    }

    // The entry of the api at exactly this place: the path starts at what it carries on its own
    function getEntryAt(api: Api, path: InformationPath): Entry | undefined {
        return findByPath(api.information, path).find(entry => getPathOf(api, entry).length === path.length);
    }

    // Whether the api carries the information at the end of the path, in the objects it goes along with
    function carries(api: Api | undefined, path: InformationPath) {
        return !!api && findByPath(api.information, path).length > 0;
    }

    // <-- Compared with what its owner sends on now -->

    function getSendable(api: Api) {
        const owner = resourceStore.getResource(api.ownerId);
        return owner ? getSendingDataSections(owner.type).flatMap(dataSection => resourceStore.getEntries(owner, dataSection)) : [];
    }

    // Whether the owner still has it where it sends from, in the same objects
    function isAtOwner(api: Api, entry: Entry) {
        return findByPath(getSendable(api), getPathOf(api, entry)).length > 0;
    }

    // What the owner has in this object, but the api does not carry: left out, or new since the object was added
    function getNotInApi(api: Api, object: Entry): NotInApi[] {
        const inApi = new Set(getEntriesIn(api, object.entryId).map(entry => entry.informationId));
        const notInApi = new Map<string, NotInApi>();
        for (const there of findByPath(getSendable(api), getPathOf(api, object))) {
            for (const { kind, informationId } of resourceStore.getChildEntries(there.entryId)) {
                if (!inApi.has(informationId)) notInApi.set(informationId, { kind, informationId, name: resourceStore.getInformationName(kind, informationId) });
            }
        }
        return [...notInApi.values()];
    }

    // <-- Compared with what goes through it -->

    // The entries of the api that these flows go through it for. An object is used as well when something in it goes
    // through the api on its own
    function getUsedEntryIds(api: Api, flows: InformationFlow[]) {
        const goesThrough = new Set(flows.flatMap(flow => findByPath(api.information, getFlowPath(flow)).map(entry => entry.entryId)));
        const isUsed = (entry: Entry): boolean => goesThrough.has(entry.entryId) || getEntriesIn(api, entry.entryId).some(isUsed);
        return new Set(api.information.filter(isUsed).map(entry => entry.entryId));
    }

    function getFlowsThrough(apiId: string) {
        return informationFlowStore.flows.filter(flow => {
            const connection = connectionStore.getConnection(flow.connectionId);
            return connection?.kind === 'api' && connection.apiId === apiId;
        });
    }

    // Whether something in an object (within) can go along with the object through the api. Without an api everything can
    function goesAlong(apiId: string | null | undefined, object: Entry, within: Entry): boolean {
        if (!apiId) return true;
        const path: InformationPath = [];
        for (let current: Entry | undefined = within; current; current = resourceStore.getEntry(current.parentEntryId)) {
            path.unshift({ kind: current.kind, informationId: current.informationId });
            if (current.entryId === object.entryId) break;
        }
        return carries(apiStore.getApi(apiId), path);
    }

    return { getEntriesIn, getEntryAt, getPathOf, carries, isAtOwner, getNotInApi, getUsedEntryIds, getFlowsThrough, goesAlong };
}
