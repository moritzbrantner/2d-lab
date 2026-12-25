"use client";

import { ChartBars } from "@moritzbrantner/charts/plain";
import { Table, type TableColumnDef } from "@moritzbrantner/tables/table";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  PageContent,
  PageDescription,
  PageHeader,
  PageTitle,
  Surface,
  SurfaceContent,
  SurfaceDescription,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { Suspense, useState } from "react";

import { type FrameCosts, countFrames } from "../lab/frame-costs";
import { loadRenderKernel } from "../lab/kernel";
import { loadScenarioWorkload } from "../lab/scenario-loader";
import { findLabScenario } from "../lab/scenarios";
import { type Measure, measures, rows, strategies } from "../lib/benchmarks";
import { formatBytes, formatCount, messageOf } from "../lib/format";
import { type Check, type Report, titleOf } from "../lib/oracle";
import { useQuery } from "../lib/query";
import { repository, sourceOf } from "../lib/repository";

const format = (measure: Measure, value: number) =>
  measure === "uploaded_bytes" ? formatBytes(value) : formatCount(value);

const titleOfScene = (id: string) => findLabScenario(id)?.title ?? id;

/** The first scene, sent again for every frame and kept on the GPU. */
const rebuilt = rows.find(({ strategy }) => strategy === "rebuild")!;
const kept = rows.find(
  ({ scenario, strategy }) => scenario === rebuilt.scenario && strategy === "one-buffer",
)!;

export function Benchmarks({ recorded }: { recorded: Report }) {
  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>What keeping shapes on the GPU saves</PageTitle>
          <PageDescription>
            The lab engine can keep the shapes of a scene on the graphics card (GPU) instead of
            sending them again for every frame. For the first scene below it then sends{" "}
            {Math.round(rebuilt.uploaded_bytes / kept.uploaded_bytes)} times less data. The counts
            are exact and the same on every computer.
          </PageDescription>
        </div>
      </PageHeader>
      <Suspense fallback={<Strategies measure={measures[0]!.id} show={() => {}} />}>
        <LinkedStrategies />
      </Suspense>
      <GpuTimes recorded={recorded} />
      <AllCounts />
    </PageContent>
  );
}

/** `?measure=draw_calls` chooses the count. */
function LinkedStrategies() {
  const [query, setQuery] = useQuery();
  const measure = measures.find(({ id }) => id === query.get("measure")) ?? measures[0]!;
  return (
    <Strategies
      measure={measure.id}
      show={(id) => setQuery({ measure: id === measures[0]!.id ? undefined : id }, "push")}
    />
  );
}

function Strategies({ measure, show }: { measure: Measure; show(measure: Measure): void }) {
  const chosen = measures.find(({ id }) => id === measure)!;
  const scenes = [...new Set(rows.map(({ scenario }) => scenario))].filter(
    (id) => rows.filter(({ scenario }) => scenario === id).length > 1,
  );
  return (
    <Surface aria-label="Ways to keep shapes" className="grid gap-4">
      <SurfaceHeader>
        <div role="group" aria-label="Count" className="mb-2 flex flex-wrap gap-2">
          {measures.map(({ id, label }) => (
            <Button
              key={id}
              variant={id === measure ? "default" : "outline"}
              aria-pressed={id === measure}
              onClick={() => show(id)}
            >
              {label}
            </Button>
          ))}
        </div>
        <SurfaceDescription>{chosen.description}</SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-6">
        {scenes.map((scene) => {
          const results = rows.filter(({ scenario }) => scenario === scene);
          return (
            <section key={scene} aria-label={titleOfScene(scene)} className="grid gap-2">
              <h2 className="font-semibold">{titleOfScene(scene)}</h2>
              <ChartBars
                ariaLabel={`${chosen.label}, ${titleOfScene(scene)}`}
                bars={results.map((row) => ({
                  id: row.strategy,
                  label: strategies[row.strategy],
                  value: row[measure],
                }))}
                formatValue={(value) => format(measure, value)}
              />
            </section>
          );
        })}
        <Recount />
      </SurfaceContent>
    </Surface>
  );
}

/** Runs the same Rust code on this device and compares every number with the committed one. */
function Recount() {
  const [status, setStatus] = useState("Checks that this device gets the same numbers");
  const [running, setRunning] = useState(false);

  async function recount() {
    setRunning(true);
    try {
      const kernel = await loadRenderKernel();
      const different: string[] = [];
      for (const [index, row] of rows.entries()) {
        setStatus(`Counting ${index + 1} of ${rows.length}`);
        await new Promise((resolve) => setTimeout(resolve));
        const workload = await loadScenarioWorkload(row.scenario);
        const counted = countFrames(kernel, workload, row.strategy, row.frames);
        if (JSON.stringify(counted) !== JSON.stringify(row)) {
          different.push(`${titleOfScene(row.scenario)}, ${strategies[row.strategy]}`);
        }
      }
      setStatus(
        different.length === 0
          ? `All ${rows.length} results are the same on this device`
          : `Different on this device: ${different.join("; ")}`,
      );
    } catch (cause) {
      setStatus(`The count stopped. ${messageOf(cause)}`);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={running} onClick={recount}>
        Count again on this device
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {status}
      </p>
    </div>
  );
}

const engines = [
  { id: "lab", label: "Lab engine", key: "custom_gpu_ms", color: "var(--charts-series-1)" },
  { id: "vello", label: "Vello", key: "vello_gpu_ms", color: "var(--charts-series-2)" },
] as const;

const microseconds = (milliseconds: number, digits: number) =>
  `${(milliseconds * 1000).toFixed(digits)} µs`;
const notMeasured = "not measured";

const timeColumns: TableColumnDef<Check>[] = [
  { id: "scene", header: "Scene", accessor: ({ name }) => titleOf(name), minWidth: 130 },
  ...engines.map(({ id, label, key }): TableColumnDef<Check> => ({
    id,
    header: label,
    align: "end",
    cellClassName: "whitespace-nowrap",
    accessor: (check) => (check[key] === null ? notMeasured : microseconds(check[key], 1)),
  })),
  {
    id: "ratio",
    header: "Lab engine to Vello",
    align: "end",
    cellClassName: "whitespace-nowrap",
    accessor: ({ gpu_ratio }) =>
      gpu_ratio === null ? notMeasured : `${gpu_ratio.toFixed(2)} times`,
  },
  {
    id: "skia",
    header: "Skia, on the processor",
    align: "end",
    cellClassName: "whitespace-nowrap",
    accessor: ({ skia_cpu_ms }) =>
      skia_cpu_ms === null ? notMeasured : microseconds(skia_cpu_ms, 0),
  },
];

function GpuTimes({ recorded }: { recorded: Report }) {
  const timed = recorded.scenarios.filter(
    ({ custom_gpu_ms, vello_gpu_ms }) => custom_gpu_ms !== null && vello_gpu_ms !== null,
  );
  const ratios = timed.map(({ custom_gpu_ms, vello_gpu_ms }) => custom_gpu_ms! / vello_gpu_ms!);
  const faster = ratios.filter((ratio) => ratio < 1).length;
  const longest = Math.max(
    ...timed.flatMap(({ custom_gpu_ms, vello_gpu_ms }) => [custom_gpu_ms!, vello_gpu_ms!]),
  );
  return (
    <Surface id="gpu-time" aria-label="GPU time" className="grid scroll-mt-20 gap-4">
      <SurfaceHeader>
        <SurfaceTitle>GPU time beside Vello</SurfaceTitle>
        <SurfaceDescription>
          The lab engine was faster than Vello in {faster} of {timed.length} scenes. It needed{" "}
          {Math.min(...ratios).toFixed(2)} to {Math.max(...ratios).toFixed(2)} times as long, and
          may need at most {recorded.gpu_margin.toFixed(1)} times. The bars show how long the GPU
          works on one frame, in millionths of a second (µs), so shorter is better. Measured on{" "}
          {recorded.date} with an {recorded.adapter.name.replace("NVIDIA GeForce ", "")}.
        </SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-4">
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          {timed.map((check) => (
            <section key={check.name} className="grid gap-1">
              <h3 className="text-sm font-semibold">{titleOf(check.name)}</h3>
              <ChartBars
                ariaLabel={`GPU time, ${titleOf(check.name)}`}
                bars={engines.map(({ id, label, key, color }) => ({
                  id,
                  label,
                  value: check[key]!,
                  color,
                }))}
                formatValue={(value) => microseconds(value, 1)}
                maximum={longest}
              />
            </section>
          ))}
        </div>
        <Table
          ariaLabel="GPU time"
          columns={timeColumns}
          density="compact"
          rowKey="name"
          rows={recorded.scenarios}
        />
        <p className="flex flex-wrap gap-4 text-sm">
          <a className="underline" href={sourceOf("scripts/record-oracle-gpu.sh")}>
            How it is recorded
          </a>
          <a className="underline" href={`${repository}/commit/${recorded.commit}`}>
            Measured code
          </a>
        </p>
      </SurfaceContent>
    </Surface>
  );
}

const countColumns: TableColumnDef<FrameCosts>[] = [
  {
    id: "scene",
    header: "Scene",
    accessor: "scenario",
    minWidth: 110,
    cell: ({ row }) => (
      <a className="underline" href={sourceOf(`web/lab/scenes/${row.scenario}.ts`)}>
        {titleOfScene(row.scenario)}
      </a>
    ),
  },
  {
    id: "strategy",
    header: "Way to draw",
    accessor: ({ strategy }) => strategies[strategy],
    minWidth: 110,
  },
  ...measures.map(({ id, label }): TableColumnDef<FrameCosts> => ({
    id,
    header: label,
    align: "end",
    cellClassName: "whitespace-nowrap",
    accessor: (row) => format(id, row[id]),
  })),
];

function AllCounts() {
  return (
    <Surface aria-label="All counts" className="grid gap-4">
      <SurfaceHeader>
        <SurfaceTitle>All counts</SurfaceTitle>
        <SurfaceDescription>
          Totals over 90 frames. Scenes with lines or independent movement cannot keep their shapes,
          so they appear once.
        </SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-4">
        <Table
          ariaLabel="All counts"
          columns={countColumns}
          density="compact"
          rowKey={(row) => `${row.scenario} ${row.strategy}`}
          rows={rows}
        />
        <p className="flex flex-wrap gap-4 text-sm">
          <a className="underline" href={sourceOf("web/lab/frame-costs.ts")}>
            Counting code
          </a>
          <a className="underline" href={sourceOf(".performance/results.json")}>
            Committed results
          </a>
        </p>
      </SurfaceContent>
    </Surface>
  );
}
