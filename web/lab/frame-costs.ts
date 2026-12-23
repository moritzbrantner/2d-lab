import type { RenderKernel } from "./kernel";
import { renderRetainedFrame, retainedRendererSupportError } from "./renderers/retained-wgpu";
import { packPolygonFrame } from "./renderers/wgpu-polygon-frame";
import type { DisplayList } from "./core/display-list";
import type { BenchmarkWorkload } from "./scenes/types";

/**
 * How the custom engine can keep a scene's geometry on the GPU:
 *
 * - `rebuild` builds and uploads all geometry every frame;
 * - `one-buffer` keeps it in one buffer, replaced whole when anything changes;
 * - `parts` keeps one buffer per part of the scene and replaces only changed parts;
 * - `visible-parts` also skips the draw calls of parts outside the picture.
 */
export type Strategy = "rebuild" | "one-buffer" | "parts" | "visible-parts";

/** Exact totals over all frames of one run. */
export type FrameCosts = {
  scenario: string;
  strategy: Strategy;
  frames: number;
  /** Shapes in the scene, summed over all frames. */
  shapes: number;
  /** Triangle corners written for the GPU. */
  vertices_built: number;
  uploaded_bytes: number;
  draw_calls: number;
};

/** The same scene with only the information a strategy may use, or `null` where it adds nothing. */
function sceneFor(strategy: Strategy, scene: DisplayList): DisplayList | null {
  const { retainedGeometryRevision, retainedGeometryChunks: parts, ...plain } = scene;
  if (strategy === "rebuild") return plain;
  if (retainedRendererSupportError(scene, false)) return null;
  if (strategy === "one-buffer") {
    return retainedGeometryRevision ? { ...plain, retainedGeometryRevision } : plain;
  }
  if (!parts) return null;
  if (strategy === "parts") {
    return {
      ...plain,
      retainedGeometryChunks: parts.map(({ commandStart, commandCount, revision }) => ({
        commandStart,
        commandCount,
        revision,
      })),
    };
  }
  return parts.some((part) => part.visible === false) ? scene : null;
}

/** Runs the benchmark's frames through the engine's own Rust geometry code, without a GPU. */
export function countFrames(
  kernel: Pick<RenderKernel, "countPolygonFrame" | "RetainedFrameCounter">,
  workload: BenchmarkWorkload,
  strategy: Strategy,
  frames: number,
): FrameCosts | null {
  if (!sceneFor(strategy, workload.create(0))) return null;
  const total: FrameCosts = {
    scenario: workload.id,
    strategy,
    frames,
    shapes: 0,
    vertices_built: 0,
    uploaded_bytes: 0,
    draw_calls: 0,
  };
  const counter = new kernel.RetainedFrameCounter();
  const built = { vertices: 0 };
  const target = {
    uploadGeometryChunk(...chunk: Parameters<typeof counter.uploadGeometryChunk>) {
      const metrics = counter.uploadGeometryChunk(...chunk);
      built.vertices += metrics[2]!;
      return metrics;
    },
    truncateGeometryChunks: counter.truncateGeometryChunks.bind(counter),
    render: counter.render.bind(counter),
  };
  const resident: Parameters<typeof renderRetainedFrame>[1] = [];

  for (let frame = 0; frame < frames; frame += 1) {
    const scene = sceneFor(strategy, workload.create(frame / 30))!;
    total.shapes += scene.commands.length;
    if (strategy === "rebuild") {
      const packed = packPolygonFrame(scene);
      const metrics = kernel.countPolygonFrame(
        packed.points,
        packed.spans,
        packed.verbs,
        packed.verbSpans,
        packed.transforms,
        packed.fillColors,
        packed.strokeColors,
        packed.strokeWidths,
        packed.miterLimits,
        packed.flags,
        scene.width,
        scene.height,
      );
      total.vertices_built += metrics[3]!;
      total.uploaded_bytes += metrics[4]!;
      total.draw_calls += metrics[5]!;
    } else {
      const stats = renderRetainedFrame(target, resident, scene);
      total.uploaded_bytes += stats.uploadBytes!;
      total.draw_calls += stats.drawCalls!;
    }
  }
  total.vertices_built += built.vertices;
  counter.free();
  return total;
}

export const strategies: readonly Strategy[] = ["rebuild", "one-buffer", "parts", "visible-parts"];
