"use client";

import { useEffect, useState } from "react";

import { type Build, type Report, type Run, folder } from "./oracle";

/**
 * The run that belongs to the published site. CI adds its report and pictures next to the pages,
 * so a local build has none: `null` then, `undefined` while loading.
 */
export function useRun(): Run | null | undefined {
  const [run, setRun] = useState<Run | null>();
  useEffect(() => {
    let live = true;
    const load = async (file: string) => {
      const response = await fetch(`${folder}/${file}`, { cache: "no-cache" });
      if (!response.ok) throw new Error(`${file} is missing`);
      return response.json();
    };
    Promise.all([load("run/report.json"), load("build.json")]).then(
      ([report, build]: [Report, Build]) => live && setRun({ report, build }),
      () => live && setRun(null),
    );
    return () => {
      live = false;
    };
  }, []);
  return run;
}
