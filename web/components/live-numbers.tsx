import type { FrameStats } from "../lab/renderers/types";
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

export function LiveNumbers({ stats }: { stats: FrameStats | undefined }) {
  return (
    <dl
      aria-label="Last frame"
      className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums"
    >
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right">{stats ? value(stats) : ""}</dd>
        </div>
      ))}
    </dl>
  );
}
