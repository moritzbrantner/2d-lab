export type WorkloadProvenance = {
  readonly kind: "lab-synthetic" | "consumer-shaped";
  readonly sourceRepository?: string;
  readonly sourceRevision?: string;
  readonly sourcePath?: string;
  readonly sourceIdentity?: string;
  readonly note: string;
};

export const workloadProvenance: Readonly<Record<string, WorkloadProvenance>> = {
  "retained-map": {
    kind: "consumer-shaped",
    sourceRepository: "moritzbrantner/maps",
    sourceRevision: "b64b31067e4384fea361ae1de1e79881441e7ff8",
    sourcePath: "docs/engine-scenarios.md",
    sourceIdentity: "camera-world-pan-v1",
    note: "The camera movement follows a journey Maps defines for its own engine. The shapes are made up for this lab.",
  },
  "maps-e2e-style": {
    kind: "consumer-shaped",
    sourceRepository: "moritzbrantner/maps",
    sourceRevision: "0ac63eed510f23d436909dbfb22528c6414bcde9",
    sourcePath: "demo/data/map-style.ts#e2eMapStyle",
    sourceIdentity: "maps-2d-lab-screen-frame/v1",
    note: "Maps decided what is shown, where and in which color. The lab only converts the exported picture into its list of shapes.",
  },
  "flat-stories-curves": {
    kind: "consumer-shaped",
    sourceRepository: "moritzbrantner/flat-stories",
    sourceRevision: "c69971965d06b5efb940c3932bfd6b07b1070aca",
    sourcePath: "features/editor/fixture.ts#fixtureDocument",
    sourceIdentity: "Nova torso/hair cubic path slice",
    note: "The curves are Nova's exact points and handles. Where the 36 copies stand was chosen here.",
  },
  "map-like": {
    kind: "consumer-shaped",
    sourceRepository: "moritzbrantner/maps",
    sourceRevision: "b64b31067e4384fea361ae1de1e79881441e7ff8",
    sourcePath: "docs/engine-scenarios.md",
    sourceIdentity: "geometry-edit-dense-v1",
    note: "The mix of areas and lines follows a dense editing journey in Maps. The shapes are made up for this lab.",
  },
  "vector-animation": {
    kind: "consumer-shaped",
    sourceRepository: "moritzbrantner/flat-stories",
    sourceRevision: "c69971965d06b5efb940c3932bfd6b07b1070aca",
    sourcePath: "features/editor/rendering/benchmarkFixture.ts",
    sourceIdentity: "Nova renderer benchmark fixture",
    note: "The amount of change per frame follows the renderer benchmark in Flat Stories. The figures are made up for this lab.",
  },
  "retained-map-churn": {
    kind: "lab-synthetic",
    note: "Made up for this lab. The changing parts stand for map tiles that a product would replace.",
  },
  "retained-map-culling": {
    kind: "lab-synthetic",
    note: "Made up for this lab. The scene itself says which parts are out of view, as a map would.",
  },
  "filled-polygons": {
    kind: "lab-synthetic",
    note: "Made up for this lab, as the simplest work every engine supports.",
  },
};
