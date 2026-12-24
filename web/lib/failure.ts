import type { Engine } from "./engines";
import { messageOf } from "./format";

/** Why an engine drew nothing: a sentence for the visitor, and what the engine itself reported. */
export type Failure = { reason: string; detail: string };

export async function explainFailure(engine: Engine, cause: unknown): Promise<Failure> {
  const reason =
    engine.needsWebGpu && !(await hasWebGpu())
      ? `${engine.renderer.name} needs WebGPU to reach the graphics card, and this browser does not offer it here.`
      : `${engine.renderer.name} stopped while drawing this scene.`;
  return { reason, detail: messageOf(cause) };
}

async function hasWebGpu(): Promise<boolean> {
  const { gpu } = navigator as { gpu?: { requestAdapter(): Promise<unknown> } };
  try {
    return Boolean(await gpu?.requestAdapter());
  } catch {
    return false;
  }
}
