import recorded from "../../docs/oracle-local-gpu.json";
import type { Report } from "./oracle";

/** The latest run on a real GPU, committed by `scripts/record-oracle-gpu.sh`. */
export const recordedRun = recorded as unknown as Report;
