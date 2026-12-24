"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import {
  PageContent,
  PageDescription,
  PageHeader,
  PageTitle,
  Surface,
  SurfaceContent,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { ChevronsLeftRight } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";

import { type Check, type Listed, imageOf, images, pictures, titleOf } from "../lib/oracle";
import { type Query, useQuery } from "../lib/query";
import { useRun } from "../lib/use-run";
import { Differences, Origin, StatusBadge, describe, noRun } from "./image-checks";

const views = [
  { id: "swipe", label: "Swipe" },
  { id: "toggle", label: "One at a time" },
  { id: "all", label: "All six" },
] as const;
type View = (typeof views)[number]["id"];

const pairs = [
  { id: "vello", left: 0, right: 1 },
  { id: "skia", left: 0, right: 2 },
  { id: "vello-skia", left: 1, right: 2 },
] as const;
type Pair = (typeof pairs)[number];

type Props = { check: Listed; previous: string; next: string };

export function ImageCheck(props: Props) {
  return (
    <Suspense fallback={<CheckView {...props} view="swipe" pair={pairs[0]} show={() => {}} />}>
      <LinkedCheck {...props} />
    </Suspense>
  );
}

/** `?view=all` chooses how to compare, and `?with=skia` which two pictures to swipe between. */
function LinkedCheck(props: Props) {
  const [query, setQuery] = useQuery();
  return (
    <CheckView
      {...props}
      view={views.find(({ id }) => id === query.get("view"))?.id ?? "swipe"}
      pair={pairs.find(({ id }) => id === query.get("with")) ?? pairs[0]}
      show={(next) => setQuery(next, "push")}
    />
  );
}

function CheckView(props: Props & { view: View; pair: Pair; show(query: Query): void }) {
  const { check: listed, previous, next, view, pair, show } = props;
  const run = useRun();
  const check = run?.report.scenarios.find(({ name }) => name === listed.name);

  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle className="flex flex-wrap items-center gap-3">
            {titleOf(listed.name)}
            {check ? <StatusBadge status={check.status} /> : null}
          </PageTitle>
          <PageDescription>{describe(listed)}</PageDescription>
        </div>
      </PageHeader>
      <div role="group" aria-label="How to compare" className="flex flex-wrap gap-2">
        {views.map(({ id, label }) => (
          <Button
            key={id}
            variant={id === view ? "default" : "outline"}
            aria-pressed={id === view}
            onClick={() => show({ view: id === "swipe" ? undefined : id })}
          >
            {label}
          </Button>
        ))}
      </div>
      {check ? (
        view === "swipe" ? (
          <Swipe key={pair.id} check={check} pair={pair} show={show} />
        ) : view === "toggle" ? (
          <OneAtATime check={check} />
        ) : (
          <AllSix check={check} />
        )
      ) : (
        <p role="status">{run === undefined ? "Loading the latest run" : noRun}</p>
      )}
      {check && view !== "swipe" ? (
        <p className="text-sm text-muted-foreground">
          In the difference pictures, black means identical.
        </p>
      ) : null}
      {check ? (
        <Surface aria-label="Measured difference" className="grid gap-4">
          <SurfaceHeader>
            <SurfaceTitle>Measured difference</SurfaceTitle>
          </SurfaceHeader>
          <SurfaceContent className="max-w-lg">
            <Differences check={check} />
          </SurfaceContent>
        </Surface>
      ) : null}
      <nav aria-label="Other scenes" className="flex flex-wrap justify-between gap-4 text-sm">
        <Link className="underline" href={`/oracle/${previous}/`}>
          Previous: {titleOf(previous)}
        </Link>
        <Link className="underline" href="/oracle/">
          All image checks
        </Link>
        <Link className="underline" href={`/oracle/${next}/`}>
          Next: {titleOf(next)}
        </Link>
      </nav>
      <Origin run={run} />
    </PageContent>
  );
}

function Picture(props: { check: Check; id: string; label: string; className?: string }) {
  const { check, id, label, className = "" } = props;
  return (
    // oxlint-disable-next-line nextjs/no-img-element -- the pictures are added after the build
    <img
      src={imageOf(check.name, id)}
      width={check.width}
      height={check.height}
      alt={label}
      draggable={false}
      className={`h-auto w-full ${className}`}
    />
  );
}

const frame = ({ width, height }: Check) => ({ maxWidth: `calc(64vh * ${width / height})` });

function Swipe(props: { check: Check; pair: Pair; show(query: Query): void }) {
  const { check, pair, show } = props;
  const [position, setPosition] = useState(50);
  const [left, right] = [pictures[pair.left], pictures[pair.right]];
  return (
    <div className="grid gap-3">
      <div role="group" aria-label="Pictures" className="flex flex-wrap gap-2">
        {pairs.map((entry) => (
          <Button
            key={entry.id}
            size="sm"
            variant={entry === pair ? "secondary" : "ghost"}
            aria-pressed={entry === pair}
            onClick={() => show({ with: entry === pairs[0] ? undefined : entry.id })}
          >
            {pictures[entry.left].label} and {pictures[entry.right].label}
          </Button>
        ))}
      </div>
      <div className="mx-auto w-full" style={frame(check)}>
        <div className="relative overflow-hidden rounded-md border border-border has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring">
          <Picture check={check} id={right.id} label={right.label} />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
            <Picture check={check} id={left.id} label={left.label} />
          </div>
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary"
            style={{ left: `${position}%` }}
          >
            <span className="absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full bg-primary text-primary-foreground">
              <ChevronsLeftRight className="size-5" />
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={position}
            onChange={(event) => setPosition(event.target.valueAsNumber)}
            aria-label={`Swipe between ${left.label} and ${right.label}`}
            className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0"
          />
        </div>
        <p className="mt-2 flex justify-between text-sm text-muted-foreground">
          <span>{left.label}</span>
          <span>Drag to compare</span>
          <span>{right.label}</span>
        </p>
      </div>
    </div>
  );
}

function OneAtATime({ check }: { check: Check }) {
  const [at, setAt] = useState(0);
  return (
    <div className="mx-auto grid w-full gap-3" style={frame(check)}>
      <button
        type="button"
        onClick={() => setAt((at + 1) % images.length)}
        aria-label={`${images[at]!.label}. Show the next picture`}
        className="overflow-hidden rounded-md border border-border"
      >
        {images.map(({ id, label }, index) => (
          <span key={id} className={index === at ? "block" : "hidden"}>
            <Picture check={check} id={id} label={label} />
          </span>
        ))}
      </button>
      <div role="group" aria-label="Pictures" className="flex flex-wrap gap-2">
        {images.map(({ id, label }, index) => (
          <Button
            key={id}
            size="sm"
            variant={index === at ? "secondary" : "ghost"}
            aria-pressed={index === at}
            onClick={() => setAt(index)}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function AllSix({ check }: { check: Check }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {images.map(({ id, label }) => (
        <figure key={id} className="grid content-start gap-1 text-sm">
          <Picture check={check} id={id} label={label} className="rounded-md" />
          <figcaption>{label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
