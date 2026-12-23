import type { Metadata } from "next";

import { ScenePage } from "../../../components/scene-page";
import { findLabScenario, labScenarios } from "../../../lab/scenarios";
import { sceneSize } from "../../../lib/scene-size";

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => labScenarios.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title, useCase } = findLabScenario((await params).id)!;
  return { title, description: useCase };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <ScenePage key={id} scenario={findLabScenario(id)!} size={await sceneSize(id)} />;
}
