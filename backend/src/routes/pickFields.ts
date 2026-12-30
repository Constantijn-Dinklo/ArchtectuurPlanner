export function pickFields(body: Record<string, unknown>, fields: readonly string[]) {
    const patch: Record<string, unknown> = {};
    for(const field of fields) {
        if(body[field] !== undefined) patch[field] = body[field];
    }
    return patch;
}
