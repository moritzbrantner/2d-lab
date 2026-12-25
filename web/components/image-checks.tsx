"use client";

import { Badge } from "@moritzbrantner/ui/components/stable/badge";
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
import Link from "next/link";

import {
  type Check,
  type Listed,
  type Run,
  differences,
  imageOf,
  images,
  statusLabels,
  titleOf,
} from "../lib/oracle";
import { repository, sourceOf } from "../lib/repository";
import { useRun } from "../lib/use-run";

export function ImageChecks({ listed }: { listed: Listed[] }) {
  const run = useRun();
  const passed = run?.report.scenarios.filter(({ status }) => status === "pass").length;
  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>Does the lab engine draw the right picture?</PageTitle>
          <PageDescription>
            Vello and Skia, two established engines, draw the same frame. Every change to this
            repository must keep the lab engine as close to them as they are to each other.
          </PageDescription>
        </div>
      </PageHeader>
      <p role="status">
        {run
          ? `${passed} of ${run.report.scenarios.length} scenes match`
          : run === null
            ? noRun
            : "Loading the latest run"}
      </p>
      {run ? (
        <p className="max-w-prose text-sm text-muted-foreground">
          A scene matches when the lab engine stays below the limits for the measured difference. In
          the difference pictures, black means identical. Open a scene to swipe between the engines.
        </p>
      ) : null}
      <ul className="grid gap-4">
        {listed.map((entry) => {
          const check = run?.report.scenarios.find(({ name }) => name === entry.name);
          return (
            <li key={entry.name}>
              <Surface aria-label={titleOf(entry.name)} className="grid gap-4">
                <SurfaceHeader>
                  <SurfaceTitle className="flex flex-wrap items-center gap-2">
                    <Link className="underline" href={`/oracle/${entry.name}/`}>
                      {titleOf(entry.name)}
                    </Link>
                    {check ? <StatusBadge status={check.status} /> : null}
                  </SurfaceTitle>
                  <SurfaceDescription>{describe(entry)}</SurfaceDescription>
                </SurfaceHeader>
                {check ? (
                  <SurfaceContent className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
                    <Differences check={check} />
                    <Link
                      href={`/oracle/${check.name}/`}
                      aria-label={`Compare the pictures of ${titleOf(check.name)}`}
                      className="grid grid-cols-3 gap-2 text-xs text-muted-foreground"
                    >
                      {images.map(({ id, label }) => (
                        <figure key={id} className="grid content-start gap-1">
                          {/* oxlint-disable-next-line nextjs/no-img-element -- added after the build */}
                          <img
                            src={imageOf(check.name, id)}
                            width={check.width}
                            height={check.height}
                            loading="lazy"
                            alt=""
                            className="h-auto w-full rounded-sm"
                          />
                          <figcaption>{label}</figcaption>
                        </figure>
                      ))}
                    </Link>
                  </SurfaceContent>
                ) : null}
              </Surface>
            </li>
          );
        })}
      </ul>
      <p id="gpu-time" className="text-sm">
        The pictures come from a computer without a graphics card, so they say nothing about speed.{" "}
        <Link className="underline" href="/benchmarks/#gpu-time">
          See GPU times
        </Link>
      </p>
      <Origin run={run} />
    </PageContent>
  );
}

export const noRun =
  "This copy of the site has no pictures. They are added when the published site is built.";

export const describe = ({ capability, width, height, commands }: Listed) =>
  `${capability[0]!.toUpperCase()}${capability.slice(1)}. ${commands.toLocaleString("en")} shapes on ${width} by ${height} pixels.`;

export function StatusBadge({ status }: { status: Check["status"] }) {
  return (
    <Badge variant={status === "pass" ? "secondary" : "destructive"}>{statusLabels[status]}</Badge>
  );
}

/** Mean and 99th percentile of every comparison, against the limits of this scene. */
export function Differences({ check }: { check: Check }) {
  const [mean, p99] = check.flip_limits;
  return (
    <div className="grid content-start gap-3 text-sm">
      <table className="w-full tabular-nums">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="font-normal">Difference</th>
            <th className="w-24 font-normal">Average</th>
            <th className="w-24 font-normal">Worst 1%</th>
          </tr>
        </thead>
        <tbody>
          {differences.map(({ key, label }) => (
            <tr key={key}>
              <td className="py-1 pr-2">{label}</td>
              <td className="py-1 pr-3">
                <Meter value={check[key].mean} limit={mean} digits={4} />
              </td>
              <td className="py-1">
                <Meter value={check[key].p99} limit={p99} digits={3} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground">
        0 is identical and 1 as different as possible. The line marks the limit: {round(mean)} on
        average, {round(p99)} for the worst 1%.
      </p>
      {[...check.problems, ...check.known_gaps].map((problem) => (
        <p key={problem}>{problem}</p>
      ))}
    </div>
  );
}

/** The report stores limits as 32-bit floats, such as 0.12999999523. */
const round = (limit: number) => String(Number(limit.toPrecision(3)));

function Meter({ value, limit, digits }: { value: number; limit: number; digits: number }) {
  const scale = limit * 1.25;
  return (
    <>
      {value.toFixed(digits)}
      <span aria-hidden="true" className="relative mt-0.5 block h-1.5 rounded-sm bg-muted">
        <span
          className="block h-full rounded-sm bg-(--charts-series-1)"
          style={{ width: `${Math.min(1, value / scale) * 100}%` }}
        />
        <span
          className="absolute -inset-y-0.5 w-0.5 bg-foreground"
          style={{ left: `${(limit / scale) * 100}%` }}
        />
      </span>
    </>
  );
}

export function Origin({ run }: { run: Run | null | undefined }) {
  return (
    <p className="flex flex-wrap gap-4 text-sm text-muted-foreground">
      {run ? (
        <>
          <span>
            Drawn on {run.build.date} with {run.report.adapter.name}
          </span>
          <a className="underline" href={`${repository}/commit/${run.build.sha}`}>
            Commit {run.build.sha.slice(0, 7)}
          </a>
          {run.build.run_url ? (
            <a className="underline" href={run.build.run_url}>
              CI run
            </a>
          ) : null}
        </>
      ) : null}
      <a className="underline" href={sourceOf("oracle/src/main.rs")}>
        Source of the check
      </a>
      <a className="underline" href="https://github.com/NVlabs/flip">
        How the difference is measured
      </a>
    </p>
  );
}
