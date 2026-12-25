import { ChartBars } from "@moritzbrantner/charts/plain";

import type { FrameStats } from "../lab/renderers/types";
import { type Engine, engines } from "../lib/engines";
import { formatBytes, formatCount, formatTime } from "../lib/format";

const rows: [label: string, value: (stats: FrameStats) => string][] = [
  ["Shapes", (stats) => formatCount(stats.commandCount)],
  ["Points", (stats) => formatCount(stats.pointCount)],
  ["Prepare", (stats) => formatTime(stats.prepareMs)],
  ["Upload", (stats) => formatTime(stats.uploadMs)],
  ["Draw", (stats) => formatTime(stats.renderMs)],
  ["Draw calls", (stats) => formatCount(stats.drawCalls)],
  ["Triangle corners", (stats) => formatCount(stats.vertexCount)],
  ["Sent to the GPU", (stats) => formatBytes(stats.uploadBytes)],
  ["Calls into Rust", (stats) => formatCount(stats.wasmCalls)],
];

/** Every engine the visitor has watched on this scene, so a switch shows what changed. */
export function FrameTimes(props: {
  times: Partial<Record<Engine["id"], number>>;
  current: Engine;
}) {
  const { times, current } = props;
  const watched = engines.filter(({ id }) => times[id] !== undefined);
  return (
    <section aria-label="Time per frame" className="grid gap-2">
      <h2 className="text-sm font-semibold">Average time per frame</h2>
      {watched.length > 0 ? (
        <ChartBars
          ariaLabel="Average time per frame"
          bars={watched.map(({ id, renderer }) => ({
            id,
            label: id === current.id ? `${renderer.name}, shown now` : renderer.name,
            value: times[id]!,
          }))}
          formatValue={formatTime}
        />
      ) : (
        <p className="text-sm">Appears while the scene is running.</p>
      )}
      <p className="text-sm text-muted-foreground">
        Shorter is better. At 60 frames a second, everything on a page has to fit into 16.7 ms.
        {watched.length === 1 ? " Choose another engine to see both here." : ""}
      </p>
    </section>
  );
}

export function LiveNumbers({ stats }: { stats: FrameStats }) {
  return (
    <section aria-label="Last frame" className="grid gap-2">
      <h2 className="text-sm font-semibold">Last frame</h2>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value(stats)}</dd>
          </div>
        ))}
      </dl>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer py-2">What these numbers mean</summary>
        <div className="grid gap-2">
          <p>
            Prepare, Upload and Draw are the three steps of a frame: work out the points, copy them
            to the graphics card (GPU), and give the orders to draw. The time the GPU then needs is
            not included.
          </p>
          <p>
            A draw call is one such order. A GPU draws triangles, so shapes are sent to it as
            triangle corners. The Canvas engines leave that to the browser, which does not say how
            much it sends, so they show 0.
          </p>
          <p>Calls into Rust counts how often the page asks the Rust code to do something.</p>
        </div>
      </details>
    </section>
  );
}
