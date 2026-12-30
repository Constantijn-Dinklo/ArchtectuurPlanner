export function updateInPlace<T extends object>(target: T, source: T) {
    const record = target as Record<string, unknown>;
    const next = source as Record<string, unknown>;
    for (const key of Object.keys(record)) {
        if (!(key in next)) delete record[key];
    }
    for (const [key, value] of Object.entries(next)) {
        if (JSON.stringify(record[key]) !== JSON.stringify(value)) record[key] = value;
    }
}

// An unchanged item stays the same object, and an unchanged list the same array: a refetch only redraws what changed
export function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
    const existing = new Map(current.map(item => [item.id, item]));
    const merged = incoming.map(item => {
        const known = existing.get(item.id);
        if (!known) return item;
        updateInPlace(known, item);
        return known;
    });
    const unchanged = merged.length === current.length && merged.every((item, index) => item === current[index]);
    return unchanged ? current : merged;
}

// Asking while a request runs gives one more after it: the running one may have started before the change
export function shareRequest(request: () => Promise<void>) {
    let running: Promise<void> | undefined;
    let next: Promise<void> | undefined;
    const run = () => {
        running = request().finally(() => { running = undefined; });
        return running;
    };
    return (): Promise<void> => {
        if (!running) return run();
        next ??= running.catch(() => undefined).then(() => {
            next = undefined;
            return run();
        });
        return next;
    };
}
