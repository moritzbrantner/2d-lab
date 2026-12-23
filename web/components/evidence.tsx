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

import { countFrames } from "../lab/frame-costs";
import { loadRenderKernel } from "../lab/kernel";
import { loadScenarioWorkload } from "../lab/scenario-loader";
import { findLabScenario } from "../lab/scenarios";
import { type Measure, measures, rows, strategies } from "../lib/costs";
import { formatBytes, formatCount, messageOf } from "../lib/format";
import { type Report, titleOf } from "../lib/oracle";
import { useQuery } from "../lib/query";
import { repository, sourceOf } from "../lib/repository";

const format = (measure: Measure, value: number) =>
  measure === "uploaded_bytes" ? formatBytes(value) : formatCount(value);

const titleOfScene = (id: string) => findLabScenario(id)?.title ?? id;

export function Evidence({ recorded }: { recorded: Report }) {
  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>What keeping shapes on the GPU saves</PageTitle>
          <PageDescription>
            Exact counts from the lab engine, the same on every computer. Any change to them has to
            be explained.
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
          const largest = Math.max(...results.map((row) => row[measure]));
          return (
            <section key={scene} aria-label={titleOfScene(scene)} className="grid gap-2">
              <h2 className="font-medium">{titleOfScene(scene)}</h2>
              <ul className="grid gap-2 text-sm">
                {results.map((row) => (
                  <Bar
                    key={row.strategy}
                    label={strategies[row.strategy]}
                    share={row[measure] / largest}
                    value={format(measure, row[measure])}
                    color="var(--series-1)"
                  />
                ))}
              </ul>
            </section>
          );
        })}
        <Recount />
      </SurfaceContent>
    </Surface>
  );
}

function Bar(props: { label: string; share: number; value: string; color: string }) {
  const { label, share, value, color } = props;
  return (
    <li className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[15rem_1fr] sm:items-center">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-4 min-w-0.5 rounded-r-sm"
          style={{ width: `calc((100% - 6rem) * ${share})`, background: color }}
        />
        <span className="whitespace-nowrap tabular-nums">{value}</span>
      </span>
    </li>
  );
}

/** Runs the same Rust code on this device and compares every number with the committed one. */
function Recount() {
  const [status, setStatus] = useState<string>();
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

function GpuTimes({ recorded }: { recorded: Report }) {
  const timed = recorded.scenarios.filter(
    ({ custom_gpu_ms, vello_gpu_ms }) => custom_gpu_ms !== null && vello_gpu_ms !== null,
  );
  const longest = Math.max(
    ...timed.flatMap(({ custom_gpu_ms, vello_gpu_ms }) => [custom_gpu_ms!, vello_gpu_ms!]),
  );
  const engines = [
    { label: "Lab engine", key: "custom_gpu_ms", color: "var(--series-1)" },
    { label: "Vello", key: "vello_gpu_ms", color: "var(--series-2)" },
  ] as const;
  return (
    <Surface id="gpu-time" aria-label="GPU time" className="grid scroll-mt-20 gap-4">
      <SurfaceHeader>
        <SurfaceTitle>GPU time beside Vello</SurfaceTitle>
        <SurfaceDescription>
          Time the GPU needs for one frame, measured on {recorded.date} with an{" "}
          {recorded.adapter.name.replace("NVIDIA GeForce ", "")}. The lab engine may take at most{" "}
          {recorded.gpu_margin.toFixed(1)} times as long as Vello.
        </SurfaceDescription>
      </SurfaceHeader>
      <SurfaceContent className="grid gap-4">
        <ul className="grid gap-4 text-sm lg:grid-cols-2 lg:gap-x-8">
          {timed.map((check) => (
            <li key={check.name} className="grid gap-1">
              <span className="font-medium">{titleOf(check.name)}</span>
              <ul className="grid gap-1">
                {engines.map(({ label, key, color }) => (
                  <Bar
                    key={key}
                    label={label}
                    share={check[key]! / longest}
                    value={`${(check[key]! * 1000).toFixed(1)} µs`}
                    color={color}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Scene</TableHead>
                <TableHead className="text-right">Lab engine to Vello</TableHead>
                <TableHead className="text-right">Skia, on the processor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recorded.scenarios.map((check) => (
                <TableRow key={check.name} className="tabular-nums">
                  <TableCell>{titleOf(check.name)}</TableCell>
                  <TableCell className="text-right">
                    {check.gpu_ratio === null
                      ? "not measured"
                      : `${check.gpu_ratio.toFixed(2)} times`}
                  </TableCell>
                  <TableCell className="text-right">
                    {check.skia_cpu_ms === null
                      ? "not measured"
                      : `${(check.skia_cpu_ms * 1000).toFixed(0)} µs`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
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
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Scene</TableHead>
                <TableHead>Way to draw</TableHead>
                {measures.map(({ id, label }) => (
                  <TableHead key={id} className="text-right">
                    {label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.scenario} ${row.strategy}`} className="tabular-nums">
                  <TableCell>
                    <a className="underline" href={sourceOf(`web/lab/scenes/${row.scenario}.ts`)}>
                      {titleOfScene(row.scenario)}
                    </a>
                  </TableCell>
                  <TableCell>{strategies[row.strategy]}</TableCell>
                  {measures.map(({ id }) => (
                    <TableCell key={id} className="text-right">
                      {format(id, row[id])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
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
