import type { DisplayList, PathCommand } from "../core/display-list";
import { countPoints, retainedGeometryMetadataError } from "../core/display-list";
import { parseHexColor } from "../geometry/color";
import type { RetainedWgpuPolygonRenderer } from "../../wasm/viz_render_kernel.js";
import { loadRenderKernel } from "../kernel";
import { ensureCanvasSize } from "./canvas-surface";
import type { FrameStats, Renderer } from "./types";
import { packPolygonFrame, polygonRendererSupportError } from "./wgpu-polygon-frame";

export interface RetainedGeometryChunkPlan {
  readonly commandStart: number;
  readonly commandCount: number;
  readonly revision?: string;
  readonly visible?: boolean;
}

interface RevisionGeometrySnapshot {
  readonly commandStart: number;
  readonly commandCount: number;
  readonly revision: string;
  readonly vertexCount: number;
}

interface ValueGeometrySnapshot {
  readonly commandStart: number;
  readonly commandCount: number;
  readonly pointValues: readonly Float32Array[];
  readonly fills: readonly string[];
  readonly vertexCount: number;
}

export type RetainedGeometrySnapshot = RevisionGeometrySnapshot | ValueGeometrySnapshot;

/** The part of the Rust renderer that decides what is resident and drawn. */
export type RetainedGeometryTarget = Pick<RetainedWgpuPolygonRenderer, "truncateGeometryChunks"> & {
  uploadGeometryChunk(
    chunkIndex: number,
    points: Float32Array,
    spans: Uint32Array,
    colors: Float32Array,
  ): ArrayLike<number>;
  render(
    transform: Float32Array,
    background: Float32Array,
    visibleChunks: Uint32Array,
    width: number,
    height: number,
  ): ArrayLike<number>;
};

interface RetainedState {
  readonly renderer: Promise<RetainedWgpuPolygonRenderer>;
  /** What each resident chunk was built from, in the renderer's order. */
  readonly resident: RetainedGeometrySnapshot[];
}

const stateByCanvas = new WeakMap<HTMLCanvasElement, RetainedState>();

function stateFor(canvas: HTMLCanvasElement): RetainedState {
  let state = stateByCanvas.get(canvas);
  if (!state) {
    const renderer = loadRenderKernel()
      .then((kernel) => kernel.createRetainedWgpuPolygonRenderer(canvas))
      .catch((error: unknown) => {
        stateByCanvas.delete(canvas);
        throw error;
      });

    state = { renderer, resident: [] };
    stateByCanvas.set(canvas, state);
  }
  return state;
}

export function retainedRendererSupportError(
  displayList: DisplayList,
  debugBounds: boolean,
): string | null {
  const metadataError = retainedGeometryMetadataError(displayList);
  if (metadataError) {
    return metadataError;
  }

  const polygonError = polygonRendererSupportError(displayList, {
    debugBounds,
  });
  if (polygonError) {
    return polygonError;
  }
  for (const [index, command] of displayList.commands.entries()) {
    if (!command.paint.fill || !command.closed) {
      return `The retained map backend fills closed polygons only; command ${index} is not one.`;
    }
    if (command.paint.stroke) {
      return `The retained map backend does not stroke; command ${index} has a stroke.`;
    }
    if (command.segments) {
      return `The retained map backend fills straight-edged polygons only; command ${index} has path segments.`;
    }
    if (!isConvexPolygon(command)) {
      return `The retained map backend triangle-fans convex polygons only; command ${index} is concave or degenerate.`;
    }
  }
  if (displayList.commands.length === 0) {
    return null;
  }

  const first = displayList.commands[0]!.transform;
  for (let index = 1; index < displayList.commands.length; index += 1) {
    if (!sameTransform(first, displayList.commands[index]!.transform)) {
      return (
        "The retained map backend requires one shared frame transform; " +
        `command ${index} has a different transform.`
      );
    }
  }

  return null;
}

/** @internal Exported so retained chunk invalidation can be regression tested. */
export function retainedGeometryChunkPlan(
  displayList: DisplayList,
): readonly RetainedGeometryChunkPlan[] {
  if (displayList.retainedGeometryChunks !== undefined) {
    return displayList.retainedGeometryChunks;
  }
  if (displayList.commands.length === 0) {
    return [];
  }

  return [
    {
      commandStart: 0,
      commandCount: displayList.commands.length,
      ...(displayList.retainedGeometryRevision === undefined
        ? {}
        : { revision: displayList.retainedGeometryRevision }),
    },
  ];
}

/** @internal Exported so visibility transport can be regression tested. */
export function retainedGeometryChunkVisibility(
  plans: readonly RetainedGeometryChunkPlan[],
): Uint32Array {
  return Uint32Array.from(plans, (plan) => (plan.visible === false ? 0 : 1));
}

/**
 * Uploads the chunks whose geometry changed, then draws the frame. `resident` follows the uploads
 * one by one, so it still describes the GPU buffers when an upload fails.
 */
export function renderRetainedFrame(
  target: RetainedGeometryTarget,
  resident: RetainedGeometrySnapshot[],
  displayList: DisplayList,
): FrameStats {
  const geometryCheckStart = performance.now();
  const plans = retainedGeometryChunkPlan(displayList);
  let prepareMs = performance.now() - geometryCheckStart;
  let uploadMs = 0;
  let uploadBytes = 0;
  let wasmCalls = 1;

  for (const [chunkIndex, plan] of plans.entries()) {
    if (retainedGeometryChunkMatchesSnapshot(resident[chunkIndex], displayList, plan)) {
      continue;
    }

    const packStart = performance.now();
    const packed = packPolygonFrame({
      width: displayList.width,
      height: displayList.height,
      background: displayList.background,
      commands: displayList.commands.slice(
        plan.commandStart,
        plan.commandStart + plan.commandCount,
      ),
    });
    prepareMs += performance.now() - packStart;

    const upload = target.uploadGeometryChunk(
      chunkIndex,
      packed.points,
      packed.spans,
      packed.fillColors,
    );
    prepareMs += upload[0] ?? 0;
    uploadMs += upload[1] ?? 0;
    uploadBytes += Math.trunc(upload[3] ?? 0);
    resident[chunkIndex] = createRetainedGeometryChunkSnapshot(
      displayList,
      plan,
      Math.trunc(upload[2] ?? 0),
    );
    wasmCalls += 1;
  }

  if (resident.length > plans.length) {
    target.truncateGeometryChunks(plans.length);
    resident.length = plans.length;
    wasmCalls += 1;
  }

  const framePackStart = performance.now();
  const transform = new Float32Array(displayList.commands[0]?.transform ?? [1, 0, 0, 1, 0, 0]);
  const backgroundColor = parseHexColor(displayList.background);
  if (!backgroundColor) {
    throw new Error("retained background could not be encoded");
  }
  const background = new Float32Array(backgroundColor);
  const visibleChunks = retainedGeometryChunkVisibility(plans);
  prepareMs += performance.now() - framePackStart;

  const metrics = target.render(
    transform,
    background,
    visibleChunks,
    displayList.width,
    displayList.height,
  );

  return {
    prepareMs,
    uploadMs: uploadMs + (metrics[0] ?? 0),
    renderMs: metrics[1] ?? 0,
    commandCount: displayList.commands.length,
    pointCount: countPoints(displayList),
    wasmCalls,
    drawCalls: Math.trunc(metrics[2] ?? 0),
    vertexCount: resident.reduce((total, snapshot) => total + snapshot.vertexCount, 0),
    uploadBytes: uploadBytes + Math.trunc(metrics[3] ?? 0),
  };
}

export const retainedWgpuRenderer: Renderer = {
  id: "wgpu-retained-map",
  name: "WebGPU · custom retained map geometry",
  support(displayList, options) {
    return retainedRendererSupportError(displayList, options.debugBounds);
  },
  async render(canvas, displayList, options) {
    const supportError = retainedRendererSupportError(displayList, options.debugBounds);
    if (supportError) {
      throw new Error(supportError);
    }

    ensureCanvasSize(canvas, displayList);
    const { renderer: pending, resident } = stateFor(canvas);
    const renderer = await pending;
    if (renderer.isDeviceLost()) {
      throw new Error("The retained WebGPU device was lost.");
    }
    return renderRetainedFrame(renderer, resident, displayList);
  },
  async dispose(canvas) {
    const state = stateByCanvas.get(canvas);
    stateByCanvas.delete(canvas);
    if (!state) {
      return;
    }

    try {
      const renderer = await state.renderer;
      renderer.free();
    } catch {
      // Initialization failure already surfaced through render().
    }
  },
};

/** @internal Exported only so the revision/fallback contract can be regression tested. */
export function createRetainedGeometryChunkSnapshot(
  displayList: DisplayList,
  plan: RetainedGeometryChunkPlan,
  vertexCount: number,
): RetainedGeometrySnapshot {
  if (plan.revision !== undefined) {
    return {
      commandStart: plan.commandStart,
      commandCount: plan.commandCount,
      revision: plan.revision,
      vertexCount,
    };
  }

  const commands = displayList.commands.slice(
    plan.commandStart,
    plan.commandStart + plan.commandCount,
  );
  return {
    commandStart: plan.commandStart,
    commandCount: plan.commandCount,
    pointValues: commands.map((command) => command.points.slice()),
    fills: commands.map((command) => command.paint.fill!),
    vertexCount,
  };
}

/** @internal Exported only so chunk invalidation can be regression tested. */
export function retainedGeometryChunkMatchesSnapshot(
  snapshot: RetainedGeometrySnapshot | undefined,
  displayList: DisplayList,
  plan: RetainedGeometryChunkPlan,
): boolean {
  if (
    !snapshot ||
    snapshot.commandStart !== plan.commandStart ||
    snapshot.commandCount !== plan.commandCount
  ) {
    return false;
  }

  if (plan.revision !== undefined) {
    return "revision" in snapshot && snapshot.revision === plan.revision;
  }
  if ("revision" in snapshot) {
    return false;
  }

  if (snapshot.pointValues.length !== plan.commandCount) {
    return false;
  }

  for (let chunkCommandIndex = 0; chunkCommandIndex < plan.commandCount; chunkCommandIndex += 1) {
    const command = displayList.commands[plan.commandStart + chunkCommandIndex]!;
    const previous = snapshot.pointValues[chunkCommandIndex]!;
    if (
      snapshot.fills[chunkCommandIndex] !== command.paint.fill ||
      previous.length !== command.points.length
    ) {
      return false;
    }

    for (let pointIndex = 0; pointIndex < previous.length; pointIndex += 1) {
      if (previous[pointIndex] !== command.points[pointIndex]) {
        return false;
      }
    }
  }
  return true;
}

/** @internal Compatibility helper for the monolithic retained contract tests. */
export function createRetainedGeometrySnapshot(
  displayList: DisplayList,
  vertexCount: number,
): RetainedGeometrySnapshot {
  return createRetainedGeometryChunkSnapshot(
    displayList,
    {
      commandStart: 0,
      commandCount: displayList.commands.length,
      ...(displayList.retainedGeometryRevision === undefined
        ? {}
        : { revision: displayList.retainedGeometryRevision }),
    },
    vertexCount,
  );
}

/** @internal Compatibility helper for the monolithic retained contract tests. */
export function retainedGeometryMatchesSnapshot(
  snapshot: RetainedGeometrySnapshot | undefined,
  displayList: DisplayList,
): boolean {
  return retainedGeometryChunkMatchesSnapshot(snapshot, displayList, {
    commandStart: 0,
    commandCount: displayList.commands.length,
    ...(displayList.retainedGeometryRevision === undefined
      ? {}
      : { revision: displayList.retainedGeometryRevision }),
  });
}

function isConvexPolygon(command: PathCommand): boolean {
  const pointCount = command.points.length / 2;
  const point = (index: number): readonly [number, number] => [
    command.points[index * 2] ?? 0,
    command.points[index * 2 + 1] ?? 0,
  ];
  // Same-signed turns are not enough: a pentagram turns one way throughout but winds twice.
  let orientation = 0;
  let turning = 0;

  for (let index = 0; index < pointCount; index += 1) {
    const first = point(index);
    const second = point((index + 1) % pointCount);
    const third = point((index + 2) % pointCount);
    const [ax, ay] = [second[0] - first[0], second[1] - first[1]];
    const [bx, by] = [third[0] - second[0], third[1] - second[1]];
    const cross = ax * by - ay * bx;
    const dot = ax * bx + ay * by;

    if (Math.abs(cross) <= 1e-5) {
      if (dot < 0) {
        return false;
      }
      continue;
    }
    turning += Math.atan2(cross, dot);

    const sign = Math.sign(cross);
    if (orientation === 0) {
      orientation = sign;
    } else if (orientation !== sign) {
      return false;
    }
  }

  return orientation !== 0 && Math.abs(turning) < 3 * Math.PI;
}

function sameTransform(left: PathCommand["transform"], right: PathCommand["transform"]): boolean {
  for (let index = 0; index < 6; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }
  return true;
}
