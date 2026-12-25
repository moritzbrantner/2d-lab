import type { Metadata } from "next";

import { ScenePage } from "../components/scene-page";
import { labScenarios } from "../lab/scenarios";
import { sceneSize } from "../lib/scene-size";

export const metadata: Metadata = {
  // The layout's title template does not reach the page beside it.
  title: { absolute: "Scenes · 2D Lab" },
  description: "Watch and measure how four engines draw the same 2D scenes in your browser.",
};

export default async function Page() {
  const scenario = labScenarios[0]!;
  return (
    <ScenePage
      scenario={scenario}
      size={await sceneSize(scenario.id)}
      heading={{
        title: "Four ways to draw the same picture",
        description: "Pick a scene and an engine, and see what every frame costs.",
      }}
    />
  );
}
