import { transformBatches } from "./geometry/transform";

export type RenderKernel = typeof import("../wasm/viz_render_kernel.js");

/** Compares the Rust affine pass with the TypeScript reference once, before anything uses it. */
export function verifyAffineAbi(kernel: Pick<RenderKernel, "transform_batches">): void {
  const geometry = {
    points: new Float32Array([0, 0, 2, 1, -3, 4, 5, -2]),
    spans: new Uint32Array([0, 4, 4, 4]),
    transforms: new Float32Array([1.25, 0.2, -0.1, 0.8, 12, -7, 0.5, -0.3, 0.4, 1.1, -2, 6]),
  };

  const expected = transformBatches(geometry);
  const actual = kernel.transform_batches(geometry.points, geometry.spans, geometry.transforms);

  if (actual.length !== expected.length) {
    throw new Error("Rust/WASM transform ABI returned an unexpected length");
  }

  for (let index = 0; index < expected.length; index += 1) {
    const difference = Math.abs((actual[index] ?? 0) - (expected[index] ?? 0));
    if (difference > 1e-5) {
      throw new Error(
        `Rust/WASM transform ABI differs from the TypeScript reference at float ${index}`,
      );
    }
  }
}

let kernel: Promise<RenderKernel> | undefined;

/** Loads the Rust kernel when the first engine needs it. */
export function loadRenderKernel(): Promise<RenderKernel> {
  kernel ??= (async () => {
    const loaded = await import("../wasm/viz_render_kernel.js");
    await loaded.default();
    verifyAffineAbi(loaded);
    return loaded;
  })();
  kernel.catch(() => (kernel = undefined));
  return kernel;
}
