import { useApiStore, type Api } from "../stores/api.store";
import { useInformationFlowStore, type InformationFlow } from "../stores/information/informationFlow.store";
import { useConnectionStore } from "../stores/connection.store";
import { useResourceStore } from "../stores/resources/resource.store";
import { useFlowItemsService } from "./flowItems.service";
import { findByPath, getSendingDataSections, type Entry, type InformationPath, type Kind } from "../types/resource.type";

export interface NotInApi {
    kind: Kind;
    informationId: string;
    name: string;
}

export function useCarriedInformationService() {
    const apiStore = useApiStore();
    const resourceStore = useResourceStore();
    const connectionStore = useConnectionStore();
    const informationFlowStore = useInformationFlowStore();
    const { getFlowPath } = useFlowItemsService();

    function getEntriesIn(api: Api, parentEntryId: string | null): Entry[] {
        return api.information
            .filter(entry => entry.parentEntryId === parentEntryId)
            .sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'));
    }

    function getPathOf(api: Api, entry: Entry): InformationPath {
        const parent = api.information.find(candidate => candidate.entryId === entry.parentEntryId);
        return [...parent ? getPathOf(api, parent) : [], { kind: entry.kind, informationId: entry.informationId }];
    }

    function getEntryAt(api: Api, path: InformationPath): Entry | undefined {
        return findByPath(api.information, path).find(entry => getPathOf(api, entry).length === path.length);
    }

    function carries(api: Api | undefined, path: InformationPath) {
        return !!api && findByPath(api.information, path).length > 0;
    }

    // <-- Compared with what its owner sends on now -->

    function getSendable(api: Api) {
        const owner = resourceStore.getResource(api.ownerId);
        return owner ? getSendingDataSections(owner.type).flatMap(dataSection => resourceStore.getEntries(owner, dataSection)) : [];
    }

    function isAtOwner(api: Api, entry: Entry) {
        return findByPath(getSendable(api), getPathOf(api, entry)).length > 0;
    }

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
