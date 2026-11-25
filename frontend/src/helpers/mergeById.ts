// Changes only the properties that differ, so whatever reads a property that stayed the same is not run again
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

// Takes over what the backend sent into the list that is already there. An item that did not change stays the same
// object, and the list stays the same array when nothing was added, removed or reordered. That way a refetch only
// redraws what actually changed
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

// Shares requests between everyone who asks at the same time. Asking while a request runs gets one more request after
// it, as the running one may have started before the change it is asked for: everyone who asks in the meantime shares
// that one. So many callers make at most two requests, and the last answer always comes after the last change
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
