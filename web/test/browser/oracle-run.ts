import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

import type { Report } from "../../lib/oracle";

const recorded = readFileSync(
  new URL("../../../docs/oracle-local-gpu.json", import.meta.url),
  "utf8",
);
/** One gray pixel. The pictures of a real run only exist on the published site. */
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==",
  "base64",
);

/** Stands in for the run that CI adds to the published site, with the shape of the committed one. */
export async function addOracleRun(page: Page, change: (report: Report) => void = () => {}) {
  const report = JSON.parse(recorded) as Report;
  change(report);
  const build = { sha: "0123456789abcdef", run_url: null, date: "2026-12-23" };
  await page.route("**/oracle/run/report.json", (route) => route.fulfill({ json: report }));
  await page.route("**/oracle/build.json", (route) => route.fulfill({ json: build }));
  await page.route("**/oracle/run/*.png", (route) =>
    route.fulfill({ body: pixel, contentType: "image/png" }),
  );
}
