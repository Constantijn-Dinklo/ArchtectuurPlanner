import type { ExternalKind } from "./resource.type";

export const EXTERNAL_KINDS: { kind: ExternalKind, label: string, icon: string }[] = [
    { kind: 'unknown', label: 'Unknown', icon: 'pi pi-globe' },
    { kind: 'system', label: 'System', icon: 'pi pi-server' },
    { kind: 'database', label: 'Database', icon: 'pi pi-database' },
    { kind: 'file', label: 'File exchange', icon: 'pi pi-file' },
    { kind: 'organisation', label: 'Organisation', icon: 'pi pi-building' }
];

export function getExternalKindInfo(kind: ExternalKind) {
    return EXTERNAL_KINDS.find(externalKind => externalKind.kind === kind) ?? EXTERNAL_KINDS[0]!;
}
