import { type Page, expect, test } from "@playwright/test";

import { labScenarios } from "../../lab/scenarios";
import { addOracleRun } from "./oracle-run";

const problems = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const found: string[] = [];
  problems.set(page, found);
  page.on("pageerror", (error) => found.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") found.push(message.text());
  });
});

test.afterEach(async ({ page }) => {
  expect(problems.get(page)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

/** The first frame of a scene as the visitor sees it. */
async function picture(page: Page, scene: string, engine: string): Promise<string> {
  await page.goto(`scenarios/${scene}/?engine=${engine}`);
  await page.getByRole("checkbox", { name: "Animate" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Standing still");
  const canvas = page.getByRole("img", { name: /, drawn by / });
  return (await canvas.screenshot({ animations: "disabled" })).toString("base64");
}

/**
 * Share of pixels that look different, and share that is not the most common color. Engines smooth
 * edges in their own way, so a pixel counts only if it differs from all nine pixels around the same
 * place in the other picture.
 */
async function compare(page: Page, first: string, second: string) {
  // The lab keeps drawing, so the comparison gets a page of its own.
  const blank = await page.context().newPage();
  const result = await blank.evaluate(
    async ([left, right]) => {
      const read = async (image: string) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${image}`)).blob(),
        );
        const { width, height } = bitmap;
        const context = new OffscreenCanvas(width, height).getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        return { width, height, data: context.getImageData(0, 0, width, height).data };
      };
      const [a, b] = [await read(left!), await read(right!)];
      const { width, height } = a;
      if (b.width !== width || b.height !== height) return { different: 1, drawn: 0 };
      const close = (at: number, other: number) =>
        [0, 1, 2].every(
          (channel) => Math.abs(a.data[at + channel]! - b.data[other + channel]!) <= 24,
        );
      const colors = new Map<number, number>();
      let different = 0;
      for (let y = 1; y < height - 1; y += 1) {
        for (let x = 1; x < width - 1; x += 1) {
          const at = (y * width + x) * 4;
          const color = (a.data[at]! << 16) | (a.data[at + 1]! << 8) | a.data[at + 2]!;
          colors.set(color, (colors.get(color) ?? 0) + 1);
          if (close(at, at)) continue;
          const near = [-1, 0, 1].some((dy) =>
            [-1, 0, 1].some((dx) => close(at, at + (dy * width + dx) * 4)),
          );
          if (!near) different += 1;
        }
      }
      const all = (width - 2) * (height - 2);
      return { different: different / all, drawn: 1 - Math.max(...colors.values()) / all };
    },
    [first, second],
  );
  await blank.close();
  return result;
}

for (const { id, title } of labScenarios) {
  test(`every engine draws the same picture: ${title}`, async ({ page }) => {
    const reference = await picture(page, id, "canvas");
    for (const engine of ["canvas-rust", "vello", "lab"]) {
      const { different, drawn } = await compare(page, reference, await picture(page, id, engine));
      expect(drawn, "the scene is not empty").toBeGreaterThan(0.05);
      // Lines thinner than a pixel of the screenshot differ most, up to 0.0075.
      expect(different, engine).toBeLessThan(0.01);
    }
  });
}

test("the comparison measures three engines", async ({ page }) => {
  await page.goto("scenarios/filled-polygons/");
  const region = page.getByRole("region", { name: "Measure this scene" });
  await region.getByRole("button", { name: "Compare three engines" }).click();
  await expect(page.getByLabel("Engine", { exact: true })).toBeDisabled();
  await expect(region.getByRole("status")).toHaveText("Measured 3 of 3 engines over 90 frames", {
    timeout: 60_000,
  });
  const calls = region.getByRole("row", { name: /^Draw calls per frame/ });
  await expect(calls.getByRole("cell")).toHaveText([
    "Draw calls per frame",
    "504",
    "not reported",
    "1",
  ]);
  await expect(page.getByLabel("Engine", { exact: true })).toBeEnabled();
});

test("bounds can be drawn by the Canvas engines only", async ({ page }) => {
  await page.goto("./");
  const bounds = page.getByRole("checkbox", { name: "Show bounds" });
  const canvas = page.getByRole("img", { name: /, drawn by / });
  await page.getByRole("checkbox", { name: "Animate" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Standing still");
  // A scene that stands still gives the same bytes until something else is drawn.
  const before = await canvas.screenshot();
  expect((await canvas.screenshot()).equals(before)).toBe(true);
  await bounds.click();
  await expect(async () => {
    expect((await canvas.screenshot()).equals(before)).toBe(false);
  }).toPass();
  await page.getByLabel("Engine", { exact: true }).selectOption("Lab engine");
  await expect(bounds).toBeDisabled();
  await expect(page.getByRole("status").first()).toHaveText("Standing still");
});

test("counting again gives the committed results", async ({ page }) => {
  await page.goto("benchmarks/");
  await page.getByRole("button", { name: "Count again on this device" }).click();
  await expect(page.getByRole("status")).toHaveText("All 14 results are the same on this device", {
    timeout: 60_000,
  });
});

test("the benchmark charts show the numbers of the tables", async ({ page }) => {
  await page.goto("benchmarks/?measure=vertices_built");
  // The page arrives with the first count and reads the address when its code has started.
  await expect(page.locator('main [aria-pressed="true"]')).toHaveText("Triangle corners built");
  const cells = (table: string) =>
    page
      .getByRole("region", { name: table, exact: true })
      .getByRole("row")
      .evaluateAll((rows) =>
        rows.slice(1).map((row) => [...row.querySelectorAll("td")].map((cell) => cell.innerText)),
      );
  const bars = (name: string) =>
    page
      .getByRole("list", { name, exact: true })
      .getByRole("listitem")
      .evaluateAll((items) =>
        items.map((item) => [item.children[0]!.textContent, item.children[1]!.textContent]),
      );
  const counts = await cells("All counts");
  for (const scene of ["Navigate a dense map", "Change one part of a map"]) {
    const rows = counts.filter(([name]) => name === scene);
    expect(rows.length).toBeGreaterThan(1);
    expect(await bars(`Triangle corners built, ${scene}`)).toEqual(
      rows.map(([, way, , corners]) => [way, corners]),
    );
  }
  const times = (await cells("GPU time")).filter(([, lab]) => lab !== "not measured");
  expect(times.length).toBeGreaterThan(0);
  for (const [scene, lab, vello] of times) {
    expect(await bars(`GPU time, ${scene}`)).toEqual([
      ["Lab engine", lab],
      ["Vello", vello],
    ]);
  }
});

test("image checks show their pictures and results", async ({ page }) => {
  await addOracleRun(page, ({ scenarios }) => {
    scenarios[1]!.status = "fail";
    scenarios[1]!.problems = ["mean 0.02 is over the limit"];
  });
  await page.goto("oracle/");
  await expect(page.getByRole("status")).toHaveText("9 of 10 scenes match");
  const failed = page.getByRole("region", { name: "Fills" });
  await expect(failed).toContainText("Differs");
  await expect(failed).toContainText("mean 0.02 is over the limit");

  await page.goto("oracle/curves/");
  const swipe = page.getByRole("slider", { name: "Swipe between Lab engine and Vello" });
  const top = page.getByRole("img", { name: "Lab engine", exact: true }).locator("..");
  await expect(top).toHaveCSS("clip-path", "inset(0px 50% 0px 0px)");
  await swipe.press("End");
  await expect(top).toHaveCSS("clip-path", "inset(0px 0% 0px 0px)");
  await page.getByRole("button", { name: "One at a time" }).click();
  await page.getByRole("button", { name: "Lab engine. Show the next picture" }).click();
  await expect(page.getByRole("button", { name: "Vello. Show the next picture" })).toBeVisible();
});

test("without a published run the image checks say so", async ({ page }) => {
  await page.goto("oracle/");
  await expect(page.getByRole("status")).toContainText("This copy of the site has no pictures");
  await expect(page.getByRole("link", { name: "Curves" })).toBeVisible();
  // The browser reports the two missing files itself.
  expect(problems.get(page)!.splice(0)).toHaveLength(2);
});

test("old addresses and the link to the other labs work", async ({ page }) => {
  await addOracleRun(page);
  await page.goto("oracle/scenario.html?s=stroke-styles");
  await expect(page).toHaveURL(/\/2d-lab\/oracle\/stroke-styles\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Stroke styles");
  await page.goto("stats/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "What keeping shapes on the GPU saves",
  );
  await page.getByRole("button", { name: "Labs" }).click();
  await expect(
    page.getByRole("dialog", { name: "Labs" }).getByRole("link", { name: /CRDT Lab/ }),
  ).toHaveAttribute("href", "https://moritzbrantner.github.io/crdt-lab/");
});

test("without WebGPU the page says so and Canvas still draws", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "gpu", { value: undefined });
  });
  await page.goto("./?engine=lab");
  await expect(page.getByRole("status").first()).toHaveText("This engine cannot draw here.");
  const reason = page.getByRole("group", { name: "Why there is no picture" });
  await expect(reason).toContainText("Lab engine needs WebGPU");
  await reason.getByRole("button", { name: "Use Canvas 2D instead" }).click();
  await expect(page.getByLabel("Engine", { exact: true })).toHaveValue("canvas");
  await expect(page.getByRole("status").first()).toHaveText("Running");
});

test("a scene stands still for visitors who ask for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await expect(page.getByRole("status").first()).toHaveText("Standing still");
  await page.getByRole("checkbox", { name: "Animate" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Running");
});

test("the frame times keep every engine the visitor has watched", async ({ page }) => {
  await page.goto("./");
  const times = page.getByRole("list", { name: "Average time per frame" }).getByRole("listitem");
  await expect(times).toHaveText([/^Canvas 2D, shown now/]);
  await page.getByLabel("Engine", { exact: true }).selectOption("Lab engine");
  await expect(times).toHaveText([/^Canvas 2D(?!,)/, /^Lab engine, shown now/]);
});

test("an unknown engine in a link shows the default", async ({ page }) => {
  await page.goto("./?engine=nope");
  await expect(page.getByLabel("Engine", { exact: true })).toHaveValue("canvas");
  await expect(page.getByRole("status").first()).toHaveText("Running");
});
