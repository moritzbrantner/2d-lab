import type { DisplayList } from "../lab/core/display-list";
import { canvas2dRenderer } from "../lab/renderers/canvas2d";
import { customWgpuRenderer, resolveCustomWgpuBackend } from "../lab/renderers/custom-wgpu";
import type { Renderer } from "../lab/renderers/types";
import { velloGpuRenderer } from "../lab/renderers/vello";
import { wasmCanvas2dRenderer } from "../lab/renderers/wasm-canvas2d";

export type Engine = {
  /** Used in links, for example `?engine=vello`. */
  id: "canvas" | "canvas-rust" | "vello" | "lab";
  description: string;
  renderer: Renderer;
  /** Part of the comparison. The Rust variant of Canvas 2D differs from it only in preparation. */
  compared: boolean;
  drawsBounds: boolean;
  needsWebGpu: boolean;
};

export const engines: readonly Engine[] = [
  {
    id: "canvas",
    description: "The browser's own 2D drawing, with points prepared in TypeScript.",
    renderer: canvas2dRenderer,
    compared: true,
    drawsBounds: true,
    needsWebGpu: false,
  },
  {
    id: "canvas-rust",
    description: "The browser's own 2D drawing, with points prepared in Rust.",
    renderer: wasmCanvas2dRenderer,
    compared: false,
    drawsBounds: true,
    needsWebGpu: false,
  },
  {
    id: "vello",
    description: "A general vector engine in Rust that draws with WebGPU.",
    renderer: velloGpuRenderer,
    compared: true,
    drawsBounds: false,
    needsWebGpu: true,
  },
  {
    id: "lab",
    description: "This lab's own engine in Rust, which draws triangles with WebGPU.",
    renderer: customWgpuRenderer,
    compared: true,
    drawsBounds: false,
    needsWebGpu: true,
  },
];

export const engineOf = (id: string | null) => engines.find((engine) => engine.id === id);

/** What the lab engine does with this scene's geometry, for the measurement table. */
export function detailOf(engine: Engine, scene: DisplayList): string | undefined {
  if (engine.id !== "lab") return undefined;
  const backend = resolveCustomWgpuBackend(scene, { debugBounds: false });
  return typeof backend === "string" ? undefined : backend.label;
}
