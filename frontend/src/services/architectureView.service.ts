import { useUIStore } from "../stores/canvas/ui.store"
import { useResourceStore } from "../stores/resources/resource.store"
import type { LevelOfDetail } from "../types/levelOfDetail"

export function useArchitectureViewService() {
  const UIStore = useUIStore();
  const resourceStore = useResourceStore();

  // Every level shows resources: they come in one request, so there is nothing to fetch per level. Searching also
  // looks inside what is hidden, like the tables of a database
  async function changeLevelOfDetail(level: LevelOfDetail) {
    UIStore.setLevelOfDetail(level);
    await resourceStore.fetchResources();
  }

  return {
    changeLevelOfDetail,
  }
}
