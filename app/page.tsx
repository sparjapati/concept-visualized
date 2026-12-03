import Link from "next/link";
import { ArrowRight, MousePointerClick } from "lucide-react";
import { Legend } from "@/components/viz/legend";
import { CONCEPTS, PUBLISHED, type Concept, type ConceptArea } from "@/lib/concepts";

const COLOUR_KEY = [
  { label: "success", colour: "var(--flow-success)" },
  { label: "failure or rollback", colour: "var(--flow-failure)" },
  { label: "primary flow", colour: "var(--flow-primary)" },
  { label: "side path", colour: "var(--flow-side)" },
];

export default function Home() {
  const published = CONCEPTS.filter((c) => PUBLISHED.has(c.slug));
  const areas = [...new Set(published.map((c) => c.area))] as ConceptArea[];

  return (
    <div className="space-y-14">
      <section className="max-w-3xl space-y-4">
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-primary" />
          Interactive explainers
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          System design, one simulation at a time
        </h1>
        <p className="text-lg text-muted-foreground text-pretty sm:text-xl">
          Interactive visual explanations of system-design concepts. Every page is built around a live simulation:
          change the inputs, break something, and watch how the system responds.
        </p>
        <Link
          href="/roadmap/"
          className="group inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          New here? Follow the roadmap: every topic in a learning order
          <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
          <span className="text-xs font-medium">The same colours mean the same thing on every page</span>
          <Legend items={COLOUR_KEY} />
        </div>
      </section>

      {areas.length === 0 ? (
        <p className="text-muted-foreground">No concepts published yet, check back soon.</p>
      ) : (
        <section aria-labelledby="concepts-heading" className="space-y-6">
          <h2 id="concepts-heading" className="flex items-baseline gap-3 border-b pb-3 text-xl font-semibold">
            Concepts
            <span className="font-mono text-sm font-normal text-muted-foreground tabular-nums">{published.length}</span>
          </h2>
          <div className="grid gap-x-6 gap-y-10 md:grid-cols-2">
            {areas.map((area) => (
              <section key={area} aria-label={area} className="flex flex-col gap-3">
                <h3 className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">{area}</h3>
                <ul className="flex flex-1 flex-col gap-4">
                  {published
                    .filter((c) => c.area === area)
                    .map((c) => (
                      <li key={c.slug} className="flex-1">
                        <ConceptCard concept={c} />
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ConceptCard({ concept }: { concept: Concept }) {
  return (
    <Link
      href={`/concepts/${concept.slug}/`}
      className="group flex h-full flex-col gap-4 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="space-y-1.5">
        <span className="flex items-center justify-between gap-3">
          <span className="text-lg font-semibold tracking-tight">{concept.title}</span>
          <ArrowRight
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none"
          />
        </span>
        <span className="block text-sm text-muted-foreground text-pretty">{concept.tagline}</span>
      </span>
      <span className="mt-auto flex gap-2 border-t pt-3 text-sm text-pretty">
        <MousePointerClick aria-hidden className="mt-0.5 size-4 shrink-0 text-flow-primary" />
        <span>
          <span className="sr-only">Try it: </span>
          {concept.tryIt}
        </span>
      </span>
    </Link>
  );
}
