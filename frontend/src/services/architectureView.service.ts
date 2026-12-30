import { useUIStore } from "../stores/canvas/ui.store"
import { useResourceStore } from "../stores/resources/resource.store"
import type { LevelOfDetail } from "../types/levelOfDetail"

export function useArchitectureViewService() {
  const UIStore = useUIStore();
  const resourceStore = useResourceStore();

  async function changeLevelOfDetail(level: LevelOfDetail) {
    UIStore.setLevelOfDetail(level);
    await resourceStore.fetchResources();
  }

  return {
    changeLevelOfDetail,
  }
}
