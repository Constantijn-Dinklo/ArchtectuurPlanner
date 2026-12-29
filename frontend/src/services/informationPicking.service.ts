import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationFieldStore } from "../stores/information/informationField.store";
import { useInformationObjectStore } from "../stores/information/informationObject.store";
import { useInformationFlowStore } from "../stores/information/informationFlow.store";
import type { Entry, InformationPath, Kind } from "../types/resource.type";
import type { PickNode, Picked } from "../types/informationTree.types";

interface EntryPickOptions {
    // Whether it is already there; path: the entry in the objects around it, from the outside in
    isPresent: (entry: Entry, path: InformationPath) => boolean;
    // Whether it may go there, e.g. through an api only what the api carries. By default anything
    allows?: (path: InformationPath) => boolean;
    // Whether this entry may be picked, e.g. only what nothing brings yet. By default any
    allowsEntry?: (entry: Entry) => boolean;
    // Only fields can go there (the columns of a table): objects only show what is in them
    fieldsOnly?: boolean;
    // What sets an entry apart from the same information elsewhere there
    hint?: (entry: Entry) => string | undefined;
}

interface DefinitionPickOptions {
    // Whether it is already there: the information in the objects around it, from the outside in
    isPresent: (path: InformationPath) => boolean;
    // Objects it cannot be picked, e.g. an object that has the one it would go in in it
    excludeObject?: (objectId: string) => boolean;
    // Without what is in the objects: only the objects and fields themselves
    flat?: boolean;
}

// What the information tree picker shows (InformationTreePicker.vue): the entries of a data section, or every field and
// object with what is in its definition
export function useInformationPickingService() {
    const resourceStore = useResourceStore();
    const informationFieldStore = useInformationFieldStore();
    const informationObjectStore = useInformationObjectStore();
    const informationFlowStore = useInformationFlowStore();

    // The entries (what is loose in a data section) with what is in them. What may not go there on its own nor in the
    // objects around it only shows when something in it may; then it cannot be picked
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

    // Every object with what is in its definition, and every field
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

    // For what is left out of a definition: the paths of ids in the object, e.g. 'address/street'
    function getLeftOutPaths(picked: Picked) {
        return picked.leaveOut.map(node => node.key.split('/').slice(1).join('/'));
    }

    // The entry information arrived at from this entry in another data section. connectionId: only through that
    // connection, as it can go there several ways, each to an entry of its own
    function getArrivalOf(sourceEntryId: string, target: { resourceId: string, dataSection: string }, connectionId?: string | null) {
        return informationFlowStore.getFlowsOutOfEntry(sourceEntryId).find(flow =>
            flow.target.resourceId === target.resourceId && flow.target.dataSection === target.dataSection &&
            (!connectionId || flow.connectionId === connectionId)
        )?.target.entryId;
    }

    return { fromEntries, fromDefinitions, getLeftOutPaths, getArrivalOf };
}
