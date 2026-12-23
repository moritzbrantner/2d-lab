/** One comparison of two pictures. 0 means identical, 1 as different as possible. */
export type Difference = { mean: number; p99: number };

export type Check = {
  name: string;
  capability: string;
  workload: string;
  width: number;
  height: number;
  commands: number;
  time_seconds: number;
  status: "pass" | "known-gap" | "fail";
  problems: string[];
  known_gaps: string[];
  /** Largest allowed mean and p99. */
  flip_limits: [mean: number, p99: number];
  vs_vello: Difference;
  vs_skia: Difference;
  noise_floor: Difference;
  custom_gpu_ms: number | null;
  vello_gpu_ms: number | null;
  skia_cpu_ms: number | null;
  gpu_ratio: number | null;
};

/** What is known about a check before it has run. */
export type Listed = Pick<Check, "name" | "capability" | "width" | "height" | "commands">;

export type Report = {
  adapter: { name: string; backend: string };
  gpu_margin: number;
  frames: number;
  scenarios: Check[];
  /** Only in the committed run on a real GPU. */
  commit?: string;
  date?: string;
};

export type Build = { sha: string; run_url: string | null; date: string };

export const pictures = [
  { id: "custom", label: "Lab engine" },
  { id: "vello", label: "Vello" },
  { id: "skia", label: "Skia" },
] as const;

export const differences = [
  { id: "custom-vs-vello.flip", key: "vs_vello", label: "Lab engine and Vello" },
  { id: "custom-vs-skia.flip", key: "vs_skia", label: "Lab engine and Skia" },
  { id: "vello-vs-skia.flip", key: "noise_floor", label: "Vello and Skia" },
] as const;

/** All six pictures of one check, in the order they are shown. */
export const images = [
  ...pictures,
  ...differences.map(({ id, label }) => ({ id, label: `Difference: ${label}` })),
];

export const folder = "/2d-lab/oracle";
export const imageOf = (name: string, id: string) => `${folder}/run/${name}.${id}.png`;

/** "stroke-crossings" becomes "Stroke crossings". */
export const titleOf = (name: string) =>
  name[0]!.toUpperCase() + name.slice(1).replaceAll("-", " ");

export const statusLabels: Record<Check["status"], string> = {
  pass: "Matches",
  "known-gap": "Known gap",
  fail: "Differs",
};

export type Run = { report: Report; build: Build };
