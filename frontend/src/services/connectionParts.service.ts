import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationSourceService, type MethodOption } from "./informationSource.service";
import type { FileType } from "../types/resource.type";
import type { ConnectionEnd, ConnectionEndTarget } from "../types/connectionEnd.types";

// A part that can be picked for a connected resource: a table, a file, an api or a way information goes
export interface PartOption {
    key: string;
    target: ConnectionEndTarget;
    label: string;
    // Already one of the parts
    disabled: boolean;
}

// One dropdown to pick a part with. A resource can have several side by side (an api, or another way)
export interface PartPicker {
    placeholder: string;
    options: PartOption[];
    emptyMessage: string;
    // Shows a search field
    filterPlaceholder?: string;
}

// Makes a new part with a name, e.g. a new table in the database
export interface PartCreator {
    placeholder: string;
    title: string;
    withFileType: boolean;
    create: (name: string, fileType: FileType) => Promise<ConnectionEndTarget | undefined>;
}

// What the parts of a connected resource are: what it reads from or writes to inside that resource, or how it gets there
export interface PartSpec {
    // Shown while there is no part yet
    emptyText: string;
    removeTitle: string;
    pickers: PartPicker[];
    creator?: PartCreator;
}

// The parts a resource can have, so a section only has to say which kind it wants. The ends are the parts there are
export function useConnectionParts() {
    const resourceStore = useResourceStore();
    const informationSourceService = useInformationSourceService();

    function isUsed(ends: ConnectionEnd[], target: ConnectionEndTarget) {
        return ends.some(end =>
            end.resourceId === target.resourceId &&
            (end.apiId ?? null) === (target.apiId ?? null)
        );
    }

    function toOptions(ends: ConnectionEnd[], targets: { target: ConnectionEndTarget, label: string }[]): PartOption[] {
        return targets
            .map(({ target, label }) => ({
                key: `${target.resourceId}:${target.apiId ?? ''}`,
                target,
                label,
                disabled: isUsed(ends, target)
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    // The tables of a database
    function tables(databaseId: string, ends: ConnectionEnd[]): PartSpec {
        return {
            emptyText: 'No table chosen yet',
            removeTitle: 'Remove this table',
            pickers: [{
                placeholder: '+ Choose a table…',
                options: toOptions(ends, resourceStore.getChildren(databaseId, 'table').map(table => ({ target: { resourceId: table.id }, label: table.name }))),
                emptyMessage: 'No tables yet',
                filterPlaceholder: 'Search table'
            }],
            creator: {
                placeholder: '+ New table',
                title: 'Add table',
                withFileType: false,
                create: async (name) => {
                    const table = await resourceStore.createResource('table', name, { parentId: databaseId });
                    return table ? { resourceId: table.id } : undefined;
                }
            }
        };
    }

    // The files of a file location
    function files(fileLocationId: string, ends: ConnectionEnd[]): PartSpec {
        const locationFiles = resourceStore.getChildren(fileLocationId, 'file');
        return {
            emptyText: 'No file chosen yet',
            removeTitle: 'Remove this file',
            pickers: [{
                placeholder: '+ Choose a file…',
                options: toOptions(ends, locationFiles.map(file => ({ target: { resourceId: file.id }, label: file.name }))),
                emptyMessage: 'No files yet',
                filterPlaceholder: 'Search file'
            }],
            creator: {
                placeholder: '+ New file',
                title: 'Add file',
                withFileType: true,
                create: async (name, fileType) => {
                    const file = await resourceStore.createResource('file', name, { parentId: fileLocationId, fileType });
                    return file ? { resourceId: file.id } : undefined;
                }
            }
        };
    }

    // The ways information goes from the source to the target, each a connection of its own: an api of the source (the
    // most common way, so it has its own dropdown, when the kinds allow one between the two), or another way. An api is
    // one way, so it is used once; another kind can be used more often (two ways by hand). resourceId is the connected
    // resource the parts are shown for
    function connectionTypes(resourceId: string, sourceId: string, targetId: string, ends: ConnectionEnd[]): PartSpec {
        const toTargets = (options: MethodOption[]) => options.map(option => ({
            key: option.key,
            target: { resourceId, connectionKind: option.kind, apiId: option.apiId },
            label: option.label
        }));
        const isOwnApi = sourceId === resourceId;
        const apiPicker: PartPicker = {
            placeholder: '+ API…',
            options: toTargets(informationSourceService.getApiMethodOptions(sourceId, targetId))
                .map(option => ({ ...option, disabled: ends.some(end => end.apiId === option.target.apiId) })),
            emptyMessage: isOwnApi ? 'This has no APIs yet' : 'The sender has no APIs yet',
            filterPlaceholder: 'Search API'
        };
        return {
            emptyText: 'No connection types yet',
            removeTitle: 'Remove this connection, with what goes through it',
            pickers: [
                ...(informationSourceService.canGoThroughApi(sourceId, targetId) ? [apiPicker] : []),
                {
                    placeholder: '+ Other way…',
                    options: toTargets(informationSourceService.getOtherMethodOptions(sourceId, targetId)).map(option => ({ ...option, disabled: false })),
                    emptyMessage: 'No other ways'
                }
            ]
        };
    }

    // The parts of a resource of any type: a database has tables, a file location files, and an application, external
    // element or script what the section chooses (the ways information goes)
    function forResource(resourceId: string, ends: ConnectionEnd[], applicationParts: () => PartSpec): PartSpec {
        const type = resourceStore.getResource(resourceId)?.type;
        if (type === 'database') return tables(resourceId, ends);
        if (type === 'fileLocation') return files(resourceId, ends);
        return applicationParts();
    }

    return { tables, files, connectionTypes, forResource };
}
