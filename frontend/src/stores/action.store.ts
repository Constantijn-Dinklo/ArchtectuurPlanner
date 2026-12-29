import { isAxiosError } from "axios";
import { defineStore } from "pinia";
import { useToast } from "primevue";
import { computed, ref } from "vue";
import { refreshWithApis } from "../services/refresh";

// How an action ended:
// - done: it was saved
// - refused: the backend answered that it was not, and nothing was changed
// - unknown: there was no answer from the backend, e.g. because the network dropped. It may have been saved
export type ActionOutcome = 'done' | 'refused' | 'unknown';

// Only an answer that refuses the request (4xx) says that nothing was changed. Any other error, and a 408 (it took too
// long), can also come from something between the browser and the backend, while the backend goes on
function isRefusal(error: unknown) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    return status !== undefined && status >= 400 && status < 500 && status !== 408;
}

function getReason(error: any): string {
    return error.response?.data?.error ?? error.response?.data?.message ?? 'This was refused, nothing was changed';
}

// The one place to send what a user does to the backend; the changes that still send it themselves move here one by one
// (Step 2 in PILOT_PLAN.md). Afterwards the screen always shows what is stored, however
// it ended, and a message says what happened when that is not simply that it is done. So whoever starts an action does
// not need to know what it changes
export const useActionStore = defineStore('action', () => {
    const toast = useToast();

    const running = ref(0);
    const isBusy = computed(() => running.value > 0);

    async function send(request: () => Promise<unknown>): Promise<{ outcome: ActionOutcome, reason?: string }> {
        try {
            await request();
            return { outcome: 'done' };
        }
        catch (error) {
            return isRefusal(error) ? { outcome: 'refused', reason: getReason(error) } : { outcome: 'unknown' };
        }
    }

    // Whether the screen shows what is stored now
    async function reload() {
        try {
            await refreshWithApis();
            return true;
        }
        catch {
            return false;
        }
    }

    function showMessage(outcome: ActionOutcome, reason: string | undefined, isReloaded: boolean) {
        if (outcome === 'done' && isReloaded) return;
        const summaries: Record<ActionOutcome, string | undefined> = {
            done: 'This was saved',
            refused: reason,
            unknown: 'It is not known whether this was saved'
        };
        // The backend can still be working on it
        const reloadedDetail = outcome === 'unknown' ? 'The screen shows what is stored now, but that can still change' : undefined;
        const detail = isReloaded ? reloadedDetail : 'The screen could not be updated: reload the page to see what is stored';
        // With more to read it stays longer
        toast.add({ severity: 'warn', summary: summaries[outcome], detail, life: detail ? 8000 : 3000 });
    }

    // Never throws: the outcome tells how it ended
    async function run(request: () => Promise<unknown>): Promise<ActionOutcome> {
        running.value++;
        try {
            const { outcome, reason } = await send(request);
            showMessage(outcome, reason, await reload());
            return outcome;
        }
        finally {
            running.value--;
        }
    }

    return { isBusy, run };
});
