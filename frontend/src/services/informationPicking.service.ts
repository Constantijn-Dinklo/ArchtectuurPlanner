import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import type { Entry, InformationPath, Kind } from "../types/resource.type";
import type { PickNode, Picked } from "../types/informationTree.types";

interface EntryPickOptions {
    // Already there, so it cannot be picked again
    isPresent: (entry: Entry, path: InformationPath) => boolean;
    // Whether it may go there, e.g. only what the api carries. Without it: anything
    allows?: (path: InformationPath) => boolean;
    // Whether this entry may be picked, e.g. only what nothing brings. Without it: any
    allowsEntry?: (entry: Entry) => boolean;
    // Objects cannot be picked, and only show what is in them
    fieldsOnly?: boolean;
    hint?: (entry: Entry) => string | undefined;
}

interface DefinitionPickOptions {
    // Already there, so it cannot be picked again
    isPresent: (path: InformationPath) => boolean;
    excludeObject?: (objectId: string) => boolean;
    // Without showing what is in the objects
    flat?: boolean;
}

export function useInformationPickingService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();

    function fromEntries(entries: Entry[], options: EntryPickOptions, around: InformationPath = []): PickNode[] {
        const allows = options.allows ?? (() => true);
        const objectsFirst = [...entries].sort((a, b) => Number(b.kind === 'object') - Number(a.kind === 'object'));
        return objectsFirst.flatMap((entry): PickNode[] => {
            const own = { kind: entry.kind, informationId: entry.informationId };
            const path = [...around, own];
            const children = fromEntries(resourceStore.getChildEntries(entry.entryId), options, path);
            const mayGo = (allows(path) || allows([own])) && (options.allowsEntry?.(entry) ?? true);
            if (!mayGo && !children.length) return [];
            return [{
                key: entry.entryId,
                kind: entry.kind,
                informationId: entry.informationId,
                entryId: entry.entryId,
                label: resourceStore.getInformationName(entry.kind, entry.informationId),
                hint: options.hint?.(entry),
                present: options.isPresent(entry, path),
                unpickable: !mayGo || (options.fieldsOnly && entry.kind === 'object'),
                children
            }];
        });
    }

    function getDefinitionChildren(objectId: string, key: string, around: InformationPath, options: DefinitionPickOptions): PickNode[] {
        return (informationObjectStore.getInformationObject(objectId)?.children ?? [])
            .map(child => toDefinitionNode(child.kind, child.id, `${key}/${child.id}`, around, options));
    }

    function toDefinitionNode(kind: Kind, informationId: string, key: string, around: InformationPath, options: DefinitionPickOptions): PickNode {
        const path = [...around, { kind, informationId }];
        return {
            key,
            kind,
            informationId,
            label: resourceStore.getInformationName(kind, informationId),
            present: options.isPresent(path),
            children: kind === 'object' && !options.flat ? getDefinitionChildren(informationId, key, path, options) : []
        };
    }

    function fromDefinitions(options: DefinitionPickOptions): PickNode[] {
        const byName = (a: PickNode, b: PickNode) => a.label.localeCompare(b.label);
        return [
            ...[...informationObjectStore.informationObjects.values()]
                .filter(object => !options.excludeObject?.(object.id))
                .map(object => toDefinitionNode('object', object.id, object.id, [], options))
                .sort(byName),
            ...[...informationFieldStore.informationFields.values()]
                .map(field => toDefinitionNode('field', field.id, field.id, [], options))
                .sort(byName)
        ];
    }

    function getLeftOutPaths(picked: Picked) {
        return picked.leaveOut.map(node => node.key.split('/').slice(1).join('/'));
    }

    function getArrivalOf(sourceEntryId: string, targetInformationSection: { resourceId: string, dataSection: string }, connectionId?: string | null) {
        return informationFlowStore.getFlowsOutOfEntry(sourceEntryId).find(flow =>
            flow.targetInformationSection.resourceId === targetInformationSection.resourceId && flow.targetInformationSection.dataSection === targetInformationSection.dataSection &&
            (!connectionId || flow.connectionId === connectionId)
        )?.targetInformationSection.entryId;
    }

    return { fromEntries, fromDefinitions, getLeftOutPaths, getArrivalOf };
}
