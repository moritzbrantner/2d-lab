import type { Metadata } from "next";

import { Evidence } from "../../components/evidence";
import { recordedRun } from "../../lib/recorded";

export const metadata: Metadata = {
  title: "Evidence",
  description: "What keeping geometry on the GPU saves, and GPU times beside Vello.",
};

export default function Page() {
  return <Evidence recorded={recordedRun} />;
}
