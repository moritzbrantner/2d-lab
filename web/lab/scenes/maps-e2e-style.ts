import { mapsScreenSnapshotToDisplayList } from "../adapters/maps-screen-snapshot";
import { mapsE2eStyleSnapshot } from "../fixtures/maps-e2e-style";
import type { BenchmarkWorkload } from "./types";

export const mapsE2eStyleWorkload: BenchmarkWorkload = {
  id: "maps-e2e-style",
  create() {
    return mapsScreenSnapshotToDisplayList(mapsE2eStyleSnapshot);
  },
};
