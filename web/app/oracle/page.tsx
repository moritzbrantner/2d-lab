import type { Metadata } from "next";

import { ImageChecks } from "../../components/image-checks";
import { listedChecks } from "../../lib/listed-checks";

export const metadata: Metadata = {
  title: "Image checks",
  description: "The lab engine compared with Vello and Skia, pixel by pixel.",
};

export default function Page() {
  return <ImageChecks listed={listedChecks} />;
}
