import { ref } from "vue";
import { useResourceStore } from "../stores/resources/resource.store";
import { getInternalFlows, type DataSection, type InformationItem } from "../types/resource.type";

interface DraggedInformation {
    resourceId: string;
    dataSection: DataSection;
    item: InformationItem;
}

// Shared between all nodes on the canvas: one piece of information is dragged at a time
const dragged = ref<DraggedInformation>();

export function useInformationDragService() {
    const resourceStore = useResourceStore();

    function start(information: DraggedInformation) {
        dragged.value = information;
    }

    function end() {
        dragged.value = undefined;
    }

    function canDrop(resourceId: string, dataSection: DataSection, targetItem?: InformationItem) {
        const from = dragged.value;
        if (!from || from.resourceId !== resourceId || (targetItem && targetItem.kind !== 'object')) return false;
        if (from.dataSection !== dataSection) {
            const type = resourceStore.getResource(resourceId)?.type;
            return !!type && getInternalFlows(type).some(flow => flow.from === from.dataSection && flow.to === dataSection);
        }
        const targetEntryId = targetItem?.entries[0]!.entryId ?? null;
        const isItself = from.item.entries.some(({ entryId }) =>
            entryId === targetEntryId || resourceStore.getEntriesWithin(entryId).some(within => within.entryId === targetEntryId)
        );
        return !isItself && from.item.entries.some(entry => entry.parentEntryId !== targetEntryId);
    }

    async function drop(resourceId: string, dataSection: DataSection, targetItem?: InformationItem) {
        const from = dragged.value;
        const allowed = canDrop(resourceId, dataSection, targetItem);
        end();
        if (!from || !allowed) return;
        const parentEntryId = targetItem?.entries[0]!.entryId ?? null;

        if (from.dataSection === dataSection) {
            for (const entry of from.item.entries.filter(candidate => candidate.parentEntryId !== parentEntryId)) {
                await resourceStore.moveInformation(resourceId, dataSection, entry.entryId, parentEntryId);
            }
            return;
        }
        const { kind, informationId, entries } = from.item;
        await resourceStore.addInformation(resourceId, dataSection, kind, {
            [kind === 'field' ? 'informationFieldId' : 'informationObjectId']: informationId,
            sourceInformationSection: { resourceId, dataSection: from.dataSection, entryId: entries[0]!.entryId },
            parentEntryId
        });
    }

    async function dropOutside() {
        const from = dragged.value;
        end();
        for (const entry of from?.item.entries.filter(candidate => candidate.parentEntryId) ?? []) {
            await resourceStore.removeInformation(from!.resourceId, from!.dataSection, entry.entryId);
        }
    }

    return { start, end, canDrop, drop, dropOutside };
}
