import type { Metadata } from "next";

import { Benchmarks } from "../../components/benchmarks";
import { recordedRun } from "../../lib/recorded";

export const metadata: Metadata = {
  title: "Benchmarks",
  description: "What keeping geometry on the GPU saves, and GPU times beside Vello.",
};

export default function Page() {
  return <Benchmarks recorded={recordedRun} />;
}
