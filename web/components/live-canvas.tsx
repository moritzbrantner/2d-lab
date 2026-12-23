"use client";

import { type RefObject, useEffect, useImperativeHandle, useRef } from "react";

import { validateDisplayList } from "../lab/core/display-list";
import type { FrameStats } from "../lab/renderers/types";
import { loadScenarioWorkload } from "../lab/scenario-loader";
import type { LabScenario } from "../lab/scenarios";
import type { Engine } from "../lib/engines";
import { messageOf } from "../lib/format";

/** Lets a measurement have the machine to itself. */
export type Live = { pause(): Promise<void>; resume(): void };

type Props = {
  engine: Engine;
  scenario: LabScenario;
  size: { width: number; height: number };
  animate: boolean;
  bounds: boolean;
  handle: RefObject<Live | null>;
  report(next: { status: string; stats?: FrameStats | undefined }): void;
};

/** How often the numbers beside the picture change. Every frame would be unreadable. */
const reportEveryMs = 250;

/** One canvas belongs to one engine, so give this component a new key for another engine. */
export function LiveCanvas(props: Props) {
  const { engine, scenario, size, animate, bounds, handle, report } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const paused = useRef(false);
  const frame = useRef<Promise<void>>(undefined);
  const disposal = useRef<Promise<void>>(undefined);

  useImperativeHandle(handle, () => ({
    async pause() {
      paused.current = true;
      await frame.current;
    },
    resume() {
      paused.current = false;
    },
  }));

  // The engine keeps its GPU device while options change and is released with the canvas.
  useEffect(() => {
    const surface = canvas.current!;
    return () => {
      const last = frame.current;
      disposal.current = (async () => {
        await last;
        await engine.renderer.dispose?.(surface);
      })();
    };
  }, [engine]);

  useEffect(() => {
    let live = true;
    let request = 0;
    let started: number | undefined;
    let reported = -Infinity;
    const surface = canvas.current!;
    report({ status: "Loading the engine" });

    async function run() {
      await disposal.current;
      const workload = await loadScenarioWorkload(scenario.id);
      async function draw(now: number) {
        started ??= now;
        const scene = workload.create(animate ? (now - started) / 1000 : 0);
        validateDisplayList(scene);
        const problem = engine.renderer.support(scene, { debugBounds: bounds });
        if (problem) throw new Error(problem);
        const stats = await engine.renderer.render(surface, scene, { debugBounds: bounds });
        if (live && now - reported >= reportEveryMs) {
          reported = now;
          report({ status: animate ? "Running" : "Standing still", stats });
        }
      }
      function next(now: number) {
        if (!live) return;
        if (paused.current) {
          started = undefined;
          request = requestAnimationFrame(next);
          return;
        }
        frame.current = draw(now).then(
          () => {
            // A scene that stands still needs no second frame.
            if (live && animate) request = requestAnimationFrame(next);
          },
          (cause: unknown) => {
            if (live) report({ status: `This engine cannot draw here. ${messageOf(cause)}` });
          },
        );
      }
      if (live) request = requestAnimationFrame(next);
    }
    run().catch((cause: unknown) => {
      if (live) report({ status: `The scene did not load. ${messageOf(cause)}` });
    });
    return () => {
      live = false;
      cancelAnimationFrame(request);
    };
  }, [engine, scenario, animate, bounds, report]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={`${scenario.title}, drawn by ${engine.renderer.name}`}
      width={size.width}
      height={size.height}
      className="mx-auto h-auto w-full rounded-md border border-border"
      style={{ maxWidth: `calc(68vh * ${size.width / size.height})` }}
    />
  );
}
