import type { Metadata } from "next";
import { ContinueLearning } from "@/components/learning";
import { ProgressLink } from "@/components/bookmarks";
import Link from "@/components/navigation-link";
import { ArrowRight } from "lucide-react";
import { ConceptDirectory } from "@/components/home/concept-directory";
import { Legend } from "@/components/viz/legend";
import { CONCEPTS, PUBLISHED, TRACKS } from "@/lib/concepts";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  description: "Interactive, hands-on visualisations of system design, Java, Spring Boot and general computing concepts.",
  path: "/",
});

const COLOUR_KEY = [
  { label: "success", colour: "var(--flow-success)" },
  { label: "failure or rollback", colour: "var(--flow-failure)" },
  { label: "primary flow", colour: "var(--flow-primary)" },
  { label: "side path", colour: "var(--flow-side)" },
];

export default function Home() {
  const published = CONCEPTS.filter((c) => PUBLISHED.has(c.slug));
  const tracks = TRACKS.map((track) => {
    return { track, concepts: published.filter((c) => c.track === track.id) };
  });

  return (
    <div className="space-y-10 sm:space-y-14">
      <section className="max-w-3xl space-y-4">
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-primary" />
          Interactive explainers
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Concepts, one simulation at a time
        </h1>
        <p className="text-lg text-muted-foreground text-pretty sm:text-xl">
          Interactive visual explanations of system design, Java, Spring Boot and general computing ideas. Every page is built around a live
          simulation: change the inputs, break something, and watch how the system responds.
        </p>
        <ContinueLearning />
        <Link
          href="/roadmap/"
          className="group inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          New here? Follow the roadmap: every topic in a learning order
          <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </Link>
        <div className="flex flex-wrap items-center gap-4"><ProgressLink /><Link href="/roadmap/#paths" className="py-3 text-sm font-medium hover:underline">Guided paths &amp; challenges →</Link></div>
        <nav aria-label="Tracks" className="flex flex-wrap gap-2">
          {tracks.map(({ track, concepts }) => (
            <a
              key={track.id}
              href={`#${track.id}`}
              className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-sm ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {track.title}
              <span className="font-mono text-xs text-muted-foreground tabular-nums">{concepts.length}</span>
            </a>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
          <span className="text-xs font-medium">The same colours mean the same thing on every page</span>
          <Legend items={COLOUR_KEY} />
        </div>
      </section>

      <ConceptDirectory />
    </div>
  );
}
