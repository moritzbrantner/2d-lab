import { oracleScenarios } from "../lab/oracle/scenarios";
import type { Listed } from "./oracle";

/** Every image check, read while building from the list the native check runs. */
export const listedChecks: Listed[] = oracleScenarios
  .map(({ name, capability, workload, timeSeconds }) => {
    const { width, height, commands } = workload.create(timeSeconds);
    return { name, capability, width, height, commands: commands.length };
  })
  .sort((left, right) => left.name.localeCompare(right.name));
