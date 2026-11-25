import { computed } from "vue";
import { useServerStore, type Server } from "../../stores/resources/server.store";


export function useServerService() {
    const serverStore = useServerStore();

    const serverMap = computed(() => {
        const map = new Map<string, Server>();

        for(const s of serverStore.servers) {
            map.set(s.id, s);
        }

        return map;
    });

    async function createServer(name: string) {
        await serverStore.createServer(name);
    }

    async function removeServer(serverId: string) {
        await serverStore.deleteServer(serverId);
    }

    function getServer(id: string): Server | undefined {
        return serverMap.value.get(id);
    }

    return { createServer, removeServer, getServer }
}
