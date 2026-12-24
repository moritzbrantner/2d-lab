"use client";

import { Badge } from "@moritzbrantner/ui/components/stable/badge";
import {
  PageContent,
  PageDescription,
  PageHeader,
  PageTitle,
  SectionGrid,
  Surface,
  SurfaceContent,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useRef, useState } from "react";

import type { FrameStats } from "../lab/renderers/types";
import { type LabScenario, labScenarios } from "../lab/scenarios";
import { workloadProvenance } from "../lab/scenes/provenance";
import { type Engine, engineOf, engines } from "../lib/engines";
import { useQuery } from "../lib/query";
import { sourceOf } from "../lib/repository";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { Controls, type Options } from "./controls";
import { type Live, LiveCanvas, type Report } from "./live-canvas";
import { FrameTimes, LiveNumbers } from "./live-numbers";
import { Measurements } from "./measurements";

type Props = {
  scenario: LabScenario;
  size: { width: number; height: number };
  /** The start page introduces the lab instead of one scene. */
  heading?: { title: string; description: string };
};

export function ScenePage(props: Props) {
  return (
    <Suspense fallback={<SceneView {...props} engine={engines[0]!} show={() => {}} />}>
      <LinkedScene {...props} />
    </Suspense>
  );
}

/** `?engine=vello` chooses the engine. It stays when the scene changes. */
function LinkedScene(props: Props) {
  const [query, setQuery] = useQuery();
  const router = useRouter();
  const engine = engineOf(query.get("engine")) ?? engines[0]!;
  const search = (chosen: Engine) => (chosen === engines[0] ? undefined : chosen.id);
  return (
    <SceneView
      {...props}
      engine={engine}
      show={({ engine: nextEngine, scenario }) => {
        if (nextEngine) setQuery({ engine: search(nextEngine) }, "push");
        if (scenario) {
          router.push(`/${scenario.path}${search(engine) ? `?engine=${engine.id}` : ""}`);
        }
      }}
    />
  );
}

type ViewProps = Props & {
  engine: Engine;
  show(change: { engine?: Engine; scenario?: LabScenario }): void;
};

function SceneView({ scenario, size, heading, engine, show }: ViewProps) {
  const reducedMotion = useReducedMotion();
  const [chosen, setChosen] = useState<Partial<Options>>({});
  const options: Options = { animate: !reducedMotion, bounds: false, ...chosen };
  const [stats, setStats] = useState<FrameStats>();
  const [times, setTimes] = useState<Partial<Record<Engine["id"], number>>>({});
  const [status, setStatus] = useState("Loading the engine");
  const [measuring, setMeasuring] = useState(false);
  const live = useRef<Live>(null);
  const report = useCallback(
    ({ status: nextStatus, stats: nextStats, frameMs }: Report) => {
      setStatus(nextStatus);
      setStats(nextStats);
      if (frameMs !== undefined) setTimes((known) => ({ ...known, [engine.id]: frameMs }));
    },
    [engine.id],
  );

  return (
    <PageContent>
      <PageHeader>
        <div>
          <PageTitle>{heading?.title ?? scenario.title}</PageTitle>
          <PageDescription>{heading?.description ?? scenario.useCase}</PageDescription>
        </div>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <LiveCanvas
          key={engine.id}
          engine={engine}
          scenario={scenario}
          size={size}
          animate={options.animate}
          bounds={options.bounds && engine.drawsBounds}
          handle={live}
          report={report}
          switchEngine={(next) => show({ engine: next })}
        />
        <div className="grid gap-4">
          <Controls
            scenario={scenario}
            engine={engine}
            options={options}
            disabled={measuring}
            show={show}
            reducedMotion={reducedMotion && chosen.animate === undefined}
            change={setChosen}
          />
          <p role="status" className="text-sm">
            {status}
          </p>
          <FrameTimes times={times} current={engine} />
          {stats ? <LiveNumbers stats={stats} /> : null}
        </div>
      </div>
      <Measurements
        key={scenario.id}
        scenario={scenario}
        engine={engine}
        bounds={options.bounds && engine.drawsBounds}
        live={live}
        measuring={measuring}
        setMeasuring={setMeasuring}
      />
      <About scenario={scenario} />
      <Scenes current={scenario} engine={engine} />
    </PageContent>
  );
}

function About({ scenario }: { scenario: LabScenario }) {
  const origin = workloadProvenance[scenario.id]!;
  return (
    <Surface aria-label="About this scene" className="grid gap-4">
      <SurfaceHeader>
        <SurfaceTitle>{scenario.title}</SurfaceTitle>
      </SurfaceHeader>
      <SurfaceContent className="grid max-w-prose gap-3">
        <p>{scenario.useCase}</p>
        <p>{scenario.question}</p>
        <p className="text-muted-foreground">{origin.note}</p>
        <p className="flex flex-wrap gap-4 text-sm">
          <a className="underline" href={sourceOf(`web/lab/scenes/${scenario.id}.ts`)}>
            Scene source
          </a>
          {origin.sourceRepository ? (
            <a
              className="underline"
              href={`https://github.com/${origin.sourceRepository}/blob/${origin.sourceRevision}/${origin.sourcePath?.split("#")[0]}`}
            >
              Original in {origin.sourceRepository.split("/")[1]}
            </a>
          ) : null}
        </p>
      </SurfaceContent>
    </Surface>
  );
}

function Scenes({ current, engine }: { current: LabScenario; engine: Engine }) {
  const search = engine === engines[0] ? "" : `?engine=${engine.id}`;
  return (
    <section aria-label="All scenes" className="grid gap-4">
      <h2 className="text-xl font-semibold">All scenes</h2>
      <SectionGrid columns="two">
        {labScenarios.map((scenario) => (
          <Surface key={scenario.id} className="grid content-start gap-2">
            <SurfaceHeader>
              <SurfaceTitle className="flex flex-wrap items-center gap-2">
                <Link className="underline" href={`/${scenario.path}${search}`}>
                  {scenario.title}
                </Link>
                {scenario.id === current.id ? <Badge variant="secondary">shown above</Badge> : null}
              </SurfaceTitle>
            </SurfaceHeader>
            <SurfaceContent className="grid gap-2 text-sm">
              <p>{scenario.useCase}</p>
              <p className="text-muted-foreground">{scenario.question}</p>
            </SurfaceContent>
          </Surface>
        ))}
      </SectionGrid>
    </section>
  );
}
