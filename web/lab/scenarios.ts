export type LabScenario = {
  readonly id: string;
  readonly title: string;
  /** What the scene shows. */
  readonly useCase: string;
  /** What comparing the engines on it answers. */
  readonly question: string;
  readonly frames: number;
  readonly path: string;
};

export const labScenarios: readonly LabScenario[] = [
  {
    id: "retained-map",
    title: "Navigate a dense map",
    useCase: "Someone pans and zooms a map of 640 filled areas that never change shape.",
    question: "How much work does it save to keep the shapes on the GPU and only move the camera?",
    frames: 90,
    path: "scenarios/retained-map/",
  },
  {
    id: "retained-map-churn",
    title: "Change one part of a map",
    useCase:
      "The same map split into 20 parts. Every ten frames one part changes while the camera moves.",
    question: "Can the lab engine keep the other 19 parts and send only the changed one?",
    frames: 90,
    path: "scenarios/retained-map-churn/",
  },
  {
    id: "retained-map-culling",
    title: "Skip what is out of view",
    useCase:
      "A map larger than the picture: 2,560 areas in 40 parts, and most parts are out of view.",
    question: "How many draw calls does it save to skip the parts nobody can see?",
    frames: 90,
    path: "scenarios/retained-map-culling/",
  },
  {
    id: "maps-e2e-style",
    title: "Draw a frame from Maps",
    useCase:
      "Land and grid lines from the Maps project, exported after it applied projection and style.",
    question: "Do the engines draw real product output exactly as it was exported?",
    frames: 90,
    path: "scenarios/maps-e2e-style/",
  },
  {
    id: "flat-stories-curves",
    title: "Draw curved figures",
    useCase:
      "Torso and hair of Nova, a character from Flat Stories, 36 times with the original curves.",
    question: "What do curves cost when an engine turns them into triangles every frame?",
    frames: 90,
    path: "scenarios/flat-stories-curves/",
  },
  {
    id: "vector-animation",
    title: "Animate figures",
    useCase: "45 figures whose position, colors and outlines all change in every frame.",
    question: "Is a general vector engine better when nothing can be kept between frames?",
    frames: 90,
    path: "scenarios/vector-animation/",
  },
  {
    id: "filled-polygons",
    title: "Redraw filled shapes",
    useCase: "504 filled shapes that move independently and have no outlines.",
    question: "How do the engines compare on the simplest work they all support?",
    frames: 90,
    path: "scenarios/filled-polygons/",
  },
  {
    id: "map-like",
    title: "Draw roads and blocks",
    useCase: "Hundreds of filled blocks and road lines, with a river that changes its shape.",
    question: "What do lines cost on top of filled areas?",
    frames: 90,
    path: "scenarios/map-like/",
  },
];

export function findLabScenario(id: string | null): LabScenario | undefined {
  return labScenarios.find((scenario) => scenario.id === id);
}
