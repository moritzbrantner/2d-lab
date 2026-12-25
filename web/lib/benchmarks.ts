import committed from "../../.performance/results.json";
import type { FrameCosts, Strategy } from "../lab/frame-costs";

/** The committed counts. CI and the benchmarks page reproduce them exactly. */
export const rows = committed as FrameCosts[];

export type Measure = "uploaded_bytes" | "vertices_built" | "draw_calls";

export const measures: { id: Measure; label: string; description: string }[] = [
  {
    id: "uploaded_bytes",
    label: "Data sent",
    description:
      "Data copied to the GPU in 90 frames. Keeping shapes there avoids almost all of it.",
  },
  {
    id: "vertices_built",
    label: "Triangle corners built",
    description: "Corners computed in 90 frames. Shapes that stay on the GPU are built once.",
  },
  {
    id: "draw_calls",
    label: "Draw calls",
    description:
      "Draw calls, the separate orders to draw, in 90 frames. This is the price of parts: each one needs its own call, unless it is out of view.",
  },
];

export const strategies: Record<Strategy, string> = {
  rebuild: "Send everything every frame",
  "one-buffer": "Keep the scene as one piece",
  parts: "Keep the scene in parts",
  "visible-parts": "Keep parts, draw visible ones",
};
