"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  StateView,
  StateViewActions,
  StateViewDescription,
  StateViewTitle,
} from "@moritzbrantner/ui/patterns";
import { type RefObject, useEffect, useImperativeHandle, useRef, useState } from "react";

import { validateDisplayList } from "../lab/core/display-list";
import type { FrameStats } from "../lab/renderers/types";
import { loadScenarioWorkload } from "../lab/scenario-loader";
import type { LabScenario } from "../lab/scenarios";
import { type Engine, engines } from "../lib/engines";
import { type Failure, explainFailure } from "../lib/failure";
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
  report(next: Report): void;
  /** Offered when this engine cannot draw. */
  switchEngine(engine: Engine): void;
};

export type Report = {
  status: string;
  stats?: FrameStats | undefined;
  /** Average time of the frames since the animation started. */
  frameMs?: number | undefined;
};

/** How often the numbers beside the picture change. Every frame would be unreadable. */
const reportEveryMs = 250;

/** The first frames also set the engine up, so they do not count towards the average. */
const setupFrames = 5;

/** One canvas belongs to one engine, so give this component a new key for another engine. */
export function LiveCanvas(props: Props) {
  const { engine, scenario, size, animate, bounds, handle, report, switchEngine } = props;
  const [shown, setShown] = useState<"loading" | "picture" | Failure>("loading");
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
    let frames = 0;
    let total = 0;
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
        frames += 1;
        if (frames > setupFrames) total += stats.prepareMs + stats.uploadMs + stats.renderMs;
        if (live && now - reported >= reportEveryMs) {
          reported = now;
          setShown("picture");
          report({
            status: animate ? "Running" : "Standing still",
            stats,
            frameMs: frames > setupFrames ? total / (frames - setupFrames) : undefined,
          });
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
          async (cause: unknown) => {
            const failure = await explainFailure(engine, cause);
            if (!live) return;
            setShown(failure);
            report({ status: "This engine cannot draw here." });
          },
        );
      }
      if (live) request = requestAnimationFrame(next);
    }
    run().catch((cause: unknown) => {
      if (!live) return;
      setShown({ reason: "The scene did not load. Try again later.", detail: messageOf(cause) });
      report({ status: "The scene did not load." });
    });
    return () => {
      live = false;
      cancelAnimationFrame(request);
    };
  }, [engine, scenario, animate, bounds, report]);

  const failure = typeof shown === "object" ? shown : undefined;
  return (
    <div
      className="relative mx-auto w-full"
      style={{ maxWidth: `calc(68vh * ${size.width / size.height})` }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${scenario.title}, drawn by ${engine.renderer.name}`}
        width={size.width}
        height={size.height}
        className={`h-auto w-full rounded-md border border-border ${failure ? "hidden" : ""}`}
      />
      {shown === "loading" ? (
        // The status beside the picture tells screen readers the same.
        <p
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center text-sm text-muted-foreground"
        >
          Loading {engine.renderer.name}
        </p>
      ) : null}
      {failure ? (
        <StateView
          role="group"
          aria-label="Why there is no picture"
          className="grid w-full place-content-center"
          style={{ aspectRatio: size.width / size.height }}
        >
          <StateViewTitle>No picture from this engine</StateViewTitle>
          <StateViewDescription>{failure.reason}</StateViewDescription>
          {engine.needsWebGpu ? (
            <StateViewActions>
              <Button onClick={() => switchEngine(engines[0]!)}>
                Use {engines[0]!.renderer.name} instead
              </Button>
            </StateViewActions>
          ) : null}
          <details className="max-w-prose text-sm text-muted-foreground">
            <summary className="cursor-pointer py-2">Technical details</summary>
            <p className="break-words">{failure.detail}</p>
          </details>
        </StateView>
      ) : null}
    </div>
  );
}
