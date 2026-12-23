// Counts what each scenario costs the custom engine, without a GPU or a clock.
//
//   bun scripts/costs.ts check          compare with the committed results, exit 1 on a difference
//   bun scripts/costs.ts update         rewrite the committed results after an intended change
//   bun scripts/costs.ts evidence DIR   write one Performance Evidence document per result
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { type FrameCosts, countFrames, strategies } from "../lab/frame-costs";
import { verifyAffineAbi } from "../lab/kernel";
import { loadScenarioWorkload } from "../lab/scenario-loader";
import { labScenarios } from "../lab/scenarios";
import * as kernel from "../wasm/viz_render_kernel.js";

const root = join(import.meta.dir, "../..");
const committed = join(root, ".performance/results.json");
const wasm = readFileSync(join(root, "web/wasm/viz_render_kernel_bg.wasm"));

const sha256 = (content: string | Uint8Array) =>
  `sha256:${new Bun.CryptoHasher("sha256").update(content).digest("hex")}`;
const git = (...command: string[]) =>
  Bun.spawnSync(["git", ...command], { cwd: root })
    .stdout.toString()
    .trim();

async function count(): Promise<FrameCosts[]> {
  kernel.initSync({ module: wasm });
  verifyAffineAbi(kernel);
  const results: FrameCosts[] = [];
  for (const { id, frames } of labScenarios) {
    const workload = await loadScenarioWorkload(id);
    for (const strategy of strategies) {
      const costs = countFrames(kernel, workload, strategy, frames);
      if (costs) results.push(costs);
    }
  }
  return results;
}

function writeEvidence(results: FrameCosts[], directory: string) {
  mkdirSync(directory, { recursive: true });
  const rustc = Bun.spawnSync(["rustc", "--version"]).stdout.toString().trim();
  const environment = {
    fingerprint: sha256(`${process.platform} ${process.arch} bun ${Bun.version} ${rustc}`),
    collector: { name: "2d-lab-frame-costs", version: "1.0.0" },
  };
  const source = {
    repository: "https://github.com/moritzbrantner/2d-lab",
    revision: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain") !== "",
  };
  const counter = (name: string, value: number, unit: string) => ({
    name,
    value,
    unit,
    measurement_type: "counter",
  });
  for (const row of results) {
    const id = `${row.scenario}/${row.strategy}`;
    const scene = readFileSync(join(root, `web/lab/scenes/${row.scenario}.ts`), "utf8");
    const document = {
      schema_version: "1.0.0",
      // The id format does not allow a leading digit, hence not "2d-lab".
      scenario: {
        id: `lab-2d/${id}`,
        workload: { id, hash: sha256(`${id} ${row.frames} frames\n${scene}`) },
      },
      source,
      environment,
      measurements: {
        useful_work: [
          counter("renderer.frames", row.frames, "count"),
          counter("renderer.shapes", row.shapes, "count"),
        ],
        induced_work: [
          counter("renderer.vertices_built", row.vertices_built, "count"),
          counter("renderer.uploaded_bytes", row.uploaded_bytes, "bytes"),
          counter("renderer.draw_calls", row.draw_calls, "count"),
        ],
        outcomes: [],
      },
    };
    writeFileSync(
      join(directory, `${row.scenario}-${row.strategy}.json`),
      `${JSON.stringify(document, null, 2)}\n`,
    );
  }
}

const [command, directory] = process.argv.slice(2);
const results = await count();
const text = `${JSON.stringify(results, null, 2)}\n`;
if (command === "update") {
  writeFileSync(committed, text);
} else if (command === "evidence" && directory) {
  writeEvidence(results, directory);
} else if (command === "check") {
  const before = JSON.parse(readFileSync(committed, "utf8")) as FrameCosts[];
  const key = (row: FrameCosts) => `${row.scenario} ${row.strategy}`;
  const lines = (rows: FrameCosts[]) => new Map(rows.map((row) => [key(row), JSON.stringify(row)]));
  const [old, now] = [lines(before), lines(results)];
  const changed = [...new Set([...old.keys(), ...now.keys()])].filter(
    (name) => old.get(name) !== now.get(name),
  );
  for (const name of changed) {
    console.log(`${name}\n  committed    ${old.get(name)}\n  this change  ${now.get(name)}`);
  }
  if (changed.length > 0) {
    console.log("Costs changed. If intended, run `bun run costs update` and explain it.");
    process.exit(1);
  }
} else {
  console.error("Usage: bun scripts/costs.ts check | update | evidence DIR");
  process.exit(2);
}
