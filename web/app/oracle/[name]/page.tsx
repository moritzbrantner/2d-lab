import type { Metadata } from "next";

import { ImageCheck } from "../../../components/image-check";
import { listedChecks } from "../../../lib/listed-checks";
import { titleOf } from "../../../lib/oracle";

type Props = { params: Promise<{ name: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => listedChecks.map(({ name }) => ({ name }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${titleOf((await params).name)}, image check` };
}

export default async function Page({ params }: Props) {
  const { name } = await params;
  const index = listedChecks.findIndex((check) => check.name === name);
  return (
    <ImageCheck
      key={name}
      check={listedChecks[index]!}
      previous={listedChecks.at(index - 1)!.name}
      next={listedChecks[(index + 1) % listedChecks.length]!.name}
    />
  );
}
