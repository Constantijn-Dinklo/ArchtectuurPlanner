import { useResourceStore } from "../stores/resources/resource.store";
import { useInformationSourceService, type MethodOption } from "./informationSource.service";
import type { FileType } from "../types/resource.type";
import type { ConnectionEnd, ConnectionEndTarget } from "../types/connectionEnd.types";

export interface PartOption {
    key: string;
    otherEnd: ConnectionEndTarget;
    label: string;
    // Already one of the parts
    disabled: boolean;
}

export interface PartPicker {
    placeholder: string;
    options: PartOption[];
    emptyMessage: string;
    // With it, the dropdown has a search field
    filterPlaceholder?: string;
}

export interface PartCreator {
    placeholder: string;
    title: string;
    withFileType: boolean;
    create: (name: string, fileType: FileType) => Promise<ConnectionEndTarget | undefined>;
}

// The parts of a connected resource: its tables or files, or the ways information goes
export interface PartSpec {
    emptyText: string;
    removeTitle: string;
    pickers: PartPicker[];
    creator?: PartCreator;
}

export function useConnectionParts() {
    const resourceStore = useResourceStore();
    const informationSourceService = useInformationSourceService();

    function isUsed(ends: ConnectionEnd[], otherEnd: ConnectionEndTarget) {
        return ends.some(end =>
            end.resourceId === otherEnd.resourceId &&
            (end.apiId ?? null) === (otherEnd.apiId ?? null)
        );
    }

    function toOptions(ends: ConnectionEnd[], otherEnds: { otherEnd: ConnectionEndTarget, label: string }[]): PartOption[] {
        return otherEnds
            .map(({ otherEnd, label }) => ({
                key: `${otherEnd.resourceId}:${otherEnd.apiId ?? ''}`,
                otherEnd,
                label,
                disabled: isUsed(ends, otherEnd)
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    function tables(databaseId: string, ends: ConnectionEnd[]): PartSpec {
        return {
            emptyText: 'No table chosen yet',
            removeTitle: 'Remove this table',
            pickers: [{
                placeholder: '+ Choose a table…',
                options: toOptions(ends, resourceStore.getChildren(databaseId, 'table').map(table => ({ otherEnd: { resourceId: table.id }, label: table.name }))),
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

    function files(fileLocationId: string, ends: ConnectionEnd[]): PartSpec {
        const locationFiles = resourceStore.getChildren(fileLocationId, 'file');
        return {
            emptyText: 'No file chosen yet',
            removeTitle: 'Remove this file',
            pickers: [{
                placeholder: '+ Choose a file…',
                options: toOptions(ends, locationFiles.map(file => ({ otherEnd: { resourceId: file.id }, label: file.name }))),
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

    function connectionTypes(resourceId: string, sourceResourceId: string, targetResourceId: string, ends: ConnectionEnd[]): PartSpec {
        const toOtherEnds = (options: MethodOption[]) => options.map(option => ({
            key: option.key,
            otherEnd: { resourceId, connectionKind: option.kind, apiId: option.apiId },
            label: option.label
        }));
        const isOwnApi = sourceResourceId === resourceId;
        const apiPicker: PartPicker = {
            placeholder: '+ API…',
            options: toOtherEnds(informationSourceService.getApiMethodOptions(sourceResourceId, targetResourceId))
                .map(option => ({ ...option, disabled: ends.some(end => end.apiId === option.otherEnd.apiId) })),
            emptyMessage: isOwnApi ? 'This has no APIs yet' : 'The sender has no APIs yet',
            filterPlaceholder: 'Search API'
        };
        return {
            emptyText: 'No connection types yet',
            removeTitle: 'Remove this connection, with what goes through it',
            pickers: [
                ...(informationSourceService.canGoThroughApi(sourceResourceId, targetResourceId) ? [apiPicker] : []),
                {
                    placeholder: '+ Other way…',
                    options: toOtherEnds(informationSourceService.getOtherMethodOptions(sourceResourceId, targetResourceId)).map(option => ({ ...option, disabled: false })),
                    emptyMessage: 'No other ways'
                }
            ]
        };
    }

    function forResource(resourceId: string, ends: ConnectionEnd[], applicationParts: () => PartSpec): PartSpec {
        const type = resourceStore.getResource(resourceId)?.type;
        if (type === 'database') return tables(resourceId, ends);
        if (type === 'fileLocation') return files(resourceId, ends);
        return applicationParts();
    }

    return { tables, files, connectionTypes, forResource };
}
