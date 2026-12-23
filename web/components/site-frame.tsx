"use client";

import { PageShell, ShowcaseShell, labCatalog } from "@moritzbrantner/ui/shell";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const pages = [
  { label: "Scenes", href: "/", under: "/scenarios/" },
  { label: "Image checks", href: "/oracle/", under: "/oracle/" },
  { label: "Benchmarks", href: "/benchmarks/", under: "/stats/" },
];

export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ShowcaseShell
      projects={labCatalog}
      currentId="2d-lab"
      homeHref="/"
      linkComponent={Link}
      familyLabel="Labs"
      nav={pages.map(({ label, href, under }) => ({
        label,
        href,
        active: pathname === href || pathname.startsWith(under),
      }))}
      builtWith={[
        {
          label: "ui",
          href: "https://github.com/moritzbrantner/ui",
          description: "Components, theme and this page frame.",
        },
        {
          label: "charts",
          href: "https://github.com/moritzbrantner/charts",
          description: "The charts of the benchmarks.",
        },
        {
          label: "tables",
          href: "https://github.com/moritzbrantner/tables",
          description: "The tables of counts and measured times.",
        },
        {
          label: "Maps",
          href: "https://github.com/moritzbrantner/maps",
          description: "Exported the frame in the scene called Draw a frame from Maps.",
        },
        {
          label: "Flat Stories",
          href: "https://github.com/moritzbrantner/flat-stories",
          description: "Drew the character in the scene called Draw curved figures.",
        },
        {
          label: "Performance Evidence",
          href: "https://github.com/moritzbrantner/performance-evidence",
          description: "Defines the format every counted result is checked against.",
        },
      ]}
    >
      <PageShell background="none" maxWidth="wide">
        {children}
      </PageShell>
    </ShowcaseShell>
  );
}
