import { loadScenarioWorkload } from "../lab/scenario-loader";

/** Read while building, so the page reserves the right space before the scene loads. */
export async function sceneSize(id: string) {
  const { width, height } = (await loadScenarioWorkload(id)).create(0);
  return { width, height };
}
