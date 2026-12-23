import { expect, test } from "bun:test";

import { addresses, events } from "../journeys/model";
import { name, planJourneys } from "../journeys/plan";

test("the journeys reach every address and use every action", () => {
  const { journeys, pairs } = planJourneys();
  const covered = [...pairs].map((pair) => pair.split(" | ") as [string, string]);
  const scenes = Object.keys(addresses).filter((address) => addresses[address]!.scene);
  expect([...new Set(covered.map(([screen]) => screen))].sort()).toEqual(
    [...Object.keys(addresses), ...scenes.map((address) => `${address} standing still`)].sort(),
  );
  expect(new Set(covered.map(([, action]) => action))).toEqual(new Set(events.map(name)));
  expect(journeys.length).toBeLessThan(18);
});
