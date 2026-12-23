import { type Page, expect, test } from "@playwright/test";
import { transition } from "xstate";

import { type Event, type State, addressOf, addresses, machine } from "../journeys/model";
import { name, planJourneys, start } from "../journeys/plan";
import { addOracleRun } from "./oracle-run";

const { journeys } = planJourneys();

async function act(page: Page, event: Event) {
  switch (event.type) {
    case "OPEN": {
      const menu = page.getByRole("button", { name: "Menu" });
      if (await menu.isVisible()) await menu.click();
      return page.getByRole("link", { name: event.link, exact: true }).first().click();
    }
    case "PICK":
      return page.getByRole("button", { name: event.button, exact: true }).click();
    case "SCENE":
      return page.getByLabel("Scene", { exact: true }).selectOption(event.option);
    case "ENGINE":
      return page.getByLabel("Engine", { exact: true }).selectOption(event.option);
    case "BACK":
      return page.goBack();
    case "FORWARD":
      return page.goForward();
    case "RELOAD":
      return page.reload();
    case "STOP":
    case "ANIMATE":
      return page.getByRole("checkbox", { name: "Animate" }).click();
    case "MEASURE": {
      const measure = page.getByRole("region", { name: "Measure this scene" });
      await measure.getByRole("button", { name: /^Measure/ }).click();
      await expect(measure.getByRole("status")).toHaveText(
        "Measured 1 of 1 engines over 90 frames",
      );
      return expect(measure.getByRole("row", { name: /^Middle frame \d/ })).toBeVisible();
    }
  }
}

async function expectState(page: Page, state: State) {
  const address = addressOf(state);
  const shown = addresses[address]!;
  await expect(page).toHaveURL((url) => url.pathname + url.search === `/2d-lab${address}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(shown.heading);
  await expect(page.getByRole("main").locator('[aria-pressed="true"]')).toHaveText(
    shown.pressed ?? [],
  );
  if (shown.scene && shown.engine) {
    await expect(page.getByLabel("Scene", { exact: true }).locator(":checked")).toHaveText(
      shown.scene,
    );
    await expect(page.getByLabel("Engine", { exact: true }).locator(":checked")).toHaveText(
      shown.engine,
    );
    await expect(
      page.getByRole("img", { name: `${shown.scene}, drawn by ${shown.engine}` }),
    ).toBeVisible();
    await expect(page.getByRole("status").first()).toHaveText(
      state.context.still ? "Standing still" : "Running",
    );
  }
}

test.describe.configure({ mode: "parallel" });

for (const [index, journey] of journeys.entries()) {
  test(`journey ${index + 1} of ${journeys.length}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await addOracleRun(page);
    await page.goto("./");
    let state: State = start;
    await expectState(page, state);
    for (const event of journey) {
      state = transition(machine, state, event)[0];
      await test.step(name(event), async () => {
        await act(page, event);
        await expectState(page, state);
      });
    }
    expect(problems).toEqual([]);
  });
}
