import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as fc from "fast-check";

import type { DisplayList } from "../../lab/core/display-list";
import { transformBatches } from "../../lab/geometry/transform";
import {
  type RetainedGeometrySnapshot,
  renderRetainedFrame,
} from "../../lab/renderers/retained-wgpu";
import { packPolygonFrame } from "../../lab/renderers/wgpu-polygon-frame";
import { retainedMapCullingScene } from "../../lab/scenes/retained-map-culling";
import * as kernel from "../../wasm/viz_render_kernel.js";

kernel.initSync({
  module: readFileSync(new URL("../../wasm/viz_render_kernel_bg.wasm", import.meta.url)),
});

const seeded = { seed: 20261223, numRuns: 400 };

test("Rust and TypeScript move points to the same place", () => {
  const coordinate = fc.integer({ min: -4000, max: 4000 }).map((value) => value / 4);
  const factor = fc.integer({ min: -300, max: 300 }).map((value) => value / 100);
  const command = fc.record({
    points: fc.array(coordinate, { minLength: 1, maxLength: 12 }).map((xs) => [...xs, ...xs]),
    transform: fc.tuple(factor, factor, factor, factor, coordinate, coordinate),
  });
  fc.assert(
    fc.property(fc.array(command, { maxLength: 8 }), (commands) => {
      let start = 0;
      const geometry = {
        points: new Float32Array(commands.flatMap(({ points }) => points)),
        spans: new Uint32Array(
          commands.flatMap(({ points }) => [
            (start += points.length) - points.length,
            points.length,
          ]),
        ),
        transforms: new Float32Array(commands.flatMap(({ transform }) => transform)),
      };
      const expected = transformBatches(geometry);
      const actual = kernel.transform_batches(geometry.points, geometry.spans, geometry.transforms);
      expect(actual.length).toBe(expected.length);
      for (const [index, value] of expected.entries()) {
        expect(Math.abs(actual[index]! - value)).toBeLessThanOrEqual(1e-2);
      }
    }),
    seeded,
  );
});

/** Remembers what was uploaded, like GPU buffers do, and fails when told to. */
class Buffers {
  parts: { points: number[]; colors: number[] }[] = [];
  uploads = 0;
  failAfter = Infinity;

  uploadGeometryChunk(index: number, points: Float32Array, _: Uint32Array, colors: Float32Array) {
    if (this.uploads >= this.failAfter) throw new Error("the upload failed");
    this.uploads += 1;
    this.parts[index] = { points: [...points], colors: [...colors] };
    return [0, 0, 0, 0];
  }
  truncateGeometryChunks(count: number) {
    this.parts.length = count;
  }
  render() {
    return [0, 0, 0, 0];
  }
}

const colors = ["#336699", "#996633", "#669933"];

/** Every part is a few squares. Its version decides where they are and what color they have. */
function sceneOf(parts: { size: number; version: number }[], revisions: boolean): DisplayList {
  let start = 0;
  return {
    width: 100,
    height: 100,
    background: "#ffffff",
    commands: parts.flatMap(({ size, version }, part) =>
      Array.from({ length: size }, (_, index) => {
        const [x, y] = [part * 20 + (version % 5), index * 20];
        return {
          kind: "path" as const,
          points: new Float32Array([x, y, x + 10, y, x + 10, y + 10, x, y + 10]),
          closed: true,
          transform: [1, 0, 0, 1, 0, 0] as const,
          paint: { fill: colors[version % 3]! },
        };
      }),
    ),
    ...(revisions
      ? {
          retainedGeometryChunks: parts.map(({ size, version }, part) => ({
            commandStart: (start += size) - size,
            commandCount: size,
            revision: `part ${part}, size ${size}, version ${version}`,
          })),
        }
      : {}),
  };
}

test("kept geometry always equals a fresh upload, also after failed uploads", () => {
  const part = fc.record({
    size: fc.integer({ min: 1, max: 3 }),
    version: fc.integer({ min: 0, max: 6 }),
  });
  const frame = fc.record({
    parts: fc.array(part, { minLength: 1, maxLength: 5 }),
    failAfter: fc.option(fc.integer({ min: 0, max: 4 }), { nil: Infinity, freq: 3 }),
  });
  fc.assert(
    fc.property(
      fc.array(frame, { minLength: 1, maxLength: 12 }),
      fc.boolean(),
      (frames, revisions) => {
        const buffers = new Buffers();
        const resident: RetainedGeometrySnapshot[] = [];
        for (const { parts, failAfter } of frames) {
          const scene = sceneOf(parts, revisions);
          const before = JSON.stringify(buffers.parts);
          Object.assign(buffers, { uploads: 0, failAfter });
          let drawn = true;
          try {
            renderRetainedFrame(buffers, resident, scene);
          } catch {
            drawn = false;
          }
          if (!drawn) continue;
          const fresh = packPolygonFrame(scene);
          expect(buffers.parts.flatMap(({ points }) => points)).toEqual([...fresh.points]);
          expect(buffers.parts.flatMap((entry) => entry.colors)).toEqual([...fresh.fillColors]);
          // Drawing the same scene again uploads nothing.
          if (before === JSON.stringify(buffers.parts)) expect(buffers.uploads).toBe(0);
        }
      },
    ),
    seeded,
  );
});

test("a part marked as outside the picture never touches it", () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 600_000 }), (milliseconds) => {
      const scene = retainedMapCullingScene.create(milliseconds / 1000);
      for (const { commandStart, commandCount, visible } of scene.retainedGeometryChunks!) {
        if (visible) continue;
        const commands = scene.commands.slice(commandStart, commandStart + commandCount);
        const points = commands.flatMap(({ points: [...p], transform: [a, , , d, e, f] }) =>
          Array.from({ length: p.length / 2 }, (_, i) => [
            a * p[i * 2]! + e,
            d * p[i * 2 + 1]! + f,
          ]),
        );
        const xs = points.map(([x]) => x!);
        const ys = points.map(([, y]) => y!);
        const outside =
          Math.max(...xs) < 0 ||
          Math.min(...xs) > scene.width ||
          Math.max(...ys) < 0 ||
          Math.min(...ys) > scene.height;
        expect(outside).toBe(true);
      }
    }),
    { ...seeded, numRuns: 60 },
  );
});
