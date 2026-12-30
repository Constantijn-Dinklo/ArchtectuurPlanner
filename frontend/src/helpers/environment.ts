const STORAGE_KEY = 'architectuurPlanner.environmentId';

export function getStoredEnvironmentId(): string | null {
    try {
        return localStorage.getItem(STORAGE_KEY);
    }
    catch {
        return null;
    }
}

export function setStoredEnvironmentId(environmentId: string) {
    try {
        localStorage.setItem(STORAGE_KEY, environmentId);
    }
    catch {
        // Without storage the selection only lasts until the page is reloaded
    }
}
