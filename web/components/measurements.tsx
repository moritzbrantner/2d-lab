"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@moritzbrantner/ui/components/stable/table";
import {
  Surface,
  SurfaceContent,
  SurfaceDescription,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { type RefObject, useState } from "react";

import { type BenchmarkResult, runRendererBenchmark } from "../lab/benchmark";
import { loadScenarioWorkload } from "../lab/scenario-loader";
import { type LabScenario, labScenarios } from "../lab/scenarios";
import { type Engine, detailOf, engines } from "../lib/engines";
import { formatBytes, formatCount, formatTime, messageOf } from "../lib/format";
import type { Live } from "./live-canvas";

type Outcome = { engine: Engine } & (
  | { result: BenchmarkResult; detail: string | undefined }
  | { error: string }
);

const rows: [label: string, value: (result: BenchmarkResult) => string][] = [
  ["Middle frame", (result) => formatTime(result.p50Ms)],
  ["Slow frame (95th percentile)", (result) => formatTime(result.p95Ms)],
  ["Average frame", (result) => formatTime(result.averageMs)],
  ["First frame on a new canvas", (result) => formatTime(result.freshSurfaceMs)],
  ["Prepare", (result) => formatTime(result.averagePrepareMs)],
  ["Upload", (result) => formatTime(result.averageUploadMs)],
  ["Draw", (result) => formatTime(result.averageRenderMs)],
  ["Draw calls per frame", (result) => formatCount(result.drawCallsPerFrame)],
  ["Triangle corners in the last frame", (result) => formatCount(result.vertexCount)],
  ["Sent to the GPU in the last frame", (result) => formatBytes(result.uploadBytesPerFrame)],
  ["Calls into Rust in the last frame", (result) => formatCount(result.wasmCallsPerFrame)],
];

export function Measurements(props: {
  scenario: LabScenario;
  engine: Engine;
  bounds: boolean;
  live: RefObject<Live | null>;
  measuring: boolean;
  setMeasuring(measuring: boolean): void;
}) {
  const { scenario, engine, bounds, live, measuring, setMeasuring } = props;
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [status, setStatus] = useState("Not measured yet");

  async function measure(chosen: readonly Engine[], debugBounds: boolean) {
    setMeasuring(true);
    setOutcomes([]);
    const collected: Outcome[] = [];
    try {
      await live.current?.pause();
      const workload = await loadScenarioWorkload(scenario.id);
      const scene = workload.create(0);
      // Another scene starts with another engine, so none always runs on a cold or warm machine.
      const first = labScenarios.findIndex(({ id }) => id === scenario.id) % chosen.length;
      for (const [index, current] of [
        ...chosen.slice(first),
        ...chosen.slice(0, first),
      ].entries()) {
        setStatus(`Measuring ${current.renderer.name}, ${index + 1} of ${chosen.length}`);
        const canvas = document.createElement("canvas");
        canvas.width = scene.width;
        canvas.height = scene.height;
        try {
          const result = await runRendererBenchmark(
            current.renderer,
            canvas,
            workload,
            debugBounds,
            scenario.frames,
          );
          collected.push({ engine: current, result, detail: detailOf(current, scene) });
        } catch (cause) {
          collected.push({ engine: current, error: messageOf(cause) });
        } finally {
          await current.renderer.dispose?.(canvas);
        }
      }
      const measured = collected.filter((outcome) => "result" in outcome).length;
      setOutcomes(
        collected.sort(
          (left, right) => engines.indexOf(left.engine) - engines.indexOf(right.engine),
        ),
      );
      setStatus(`Measured ${measured} of ${chosen.length} engines over ${scenario.frames} frames`);
    } catch (cause) {
      setStatus(`The measurement stopped. ${messageOf(cause)}`);
    } finally {
      live.current?.resume();
      setMeasuring(false);
    }
  }

  const measured = outcomes.filter((outcome) => "result" in outcome);
  const failed = outcomes.filter((outcome) => "error" in outcome);
  return (
    <Surface aria-label="Measure this scene" className="grid gap-4">
      <SurfaceHeader>
        <SurfaceTitle>Measure it on this device</SurfaceTitle>
        <SurfaceDescription>
          Every engine draws the same {scenario.frames} frames. The times are what the
          browser&apos;s main thread waits, not how long the GPU works.
        </SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={measuring}
            onClick={() =>
              measure(
                engines.filter(({ compared }) => compared),
                false,
              )
            }
          >
            Compare three engines
          </Button>
          <Button variant="outline" disabled={measuring} onClick={() => measure([engine], bounds)}>
            Measure {engine.renderer.name}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {status}
          </p>
        </div>
        {measured.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Per frame</TableHead>
                  {measured.map(({ engine: { id, renderer }, detail }) => (
                    <TableHead key={id} className="text-right">
                      {renderer.name}
                      {detail ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {detail}
                        </span>
                      ) : null}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(([label, value]) => (
                  <TableRow key={label} className="tabular-nums">
                    <TableCell>{label}</TableCell>
                    {measured.map(({ engine: { id }, result }) => (
                      <TableCell key={id} className="text-right">
                        {value(result)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
        {failed.map(({ engine: { id, renderer }, error }) => (
          <p key={id} className="text-sm">
            {renderer.name}: {error}
          </p>
        ))}
      </SurfaceContent>
    </Surface>
  );
}
