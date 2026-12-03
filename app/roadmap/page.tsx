import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { PUBLISHED, getConcept } from "@/lib/concepts";
import { ROADMAP, isPublishedStep, type RoadmapStep } from "@/lib/roadmap";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Roadmap",
  description: "System design in a learning order: eight stages from how a request travels to keeping services consistent.",
};

const total = ROADMAP.reduce((n, s) => n + s.steps.length, 0);
const live = ROADMAP.reduce((n, s) => n + s.steps.filter(isPublishedStep).length, 0);
/** The global step number each stage starts from. */
const firstNumber = ROADMAP.map((_, i) => ROADMAP.slice(0, i).reduce((n, s) => n + s.steps.length, 0) + 1);

export default function RoadmapPage() {
  return (
    <div className="space-y-12">
      <header className="max-w-3xl space-y-3">
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-primary" />
          Learning order
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">System design roadmap</h1>
        <p className="text-lg text-muted-foreground text-pretty sm:text-xl">
          The topics in an order that builds: each stage leans on the ones before it. Work down the list, or jump to what you
          need.
        </p>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono tabular-nums text-foreground">{live}</span> of {total} topics have an interactive page so
          far; the rest are marked coming soon.
        </p>
        <div aria-hidden className="h-1.5 max-w-md overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-flow-primary" style={{ width: `${(live / total) * 100}%` }} />
        </div>
      </header>

      <ol className="space-y-10">
        {ROADMAP.map((stage, i) => (
          <li key={stage.title} className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-8">
            <div className="space-y-1">
              <p className="font-mono text-xs font-medium tracking-widest text-flow-primary uppercase">Stage {i + 1}</p>
              <h2 className="text-xl font-semibold tracking-tight">{stage.title}</h2>
              <p className="text-sm text-muted-foreground text-pretty">{stage.goal}</p>
            </div>
            <ol className="space-y-2">
              {stage.steps.map((step, j) => (
                <li key={isPublishedStep(step) ? step.slug : step.upcoming}>
                  <Step step={step} number={firstNumber[i] + j} />
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Step({ step, number }: { step: RoadmapStep; number: number }) {
  const badge = (
    <span
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs tabular-nums",
        isPublishedStep(step) ? "bg-flow-primary/15 text-flow-primary" : "bg-muted text-muted-foreground",
      )}
    >
      {number}
    </span>
  );

  if (isPublishedStep(step) && PUBLISHED.has(step.slug)) {
    const c = getConcept(step.slug);
    return (
      <Link
        href={`/concepts/${c.slug}/`}
        className="group flex gap-3 rounded-xl p-3 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {badge}
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="font-medium">{c.title}</span>
            <ArrowRight
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </span>
          <span className="block text-sm text-muted-foreground text-pretty">{c.tagline}</span>
          <span className="mt-1 block text-xs text-flow-primary text-pretty">Why here: {step.why}</span>
        </span>
      </Link>
    );
  }

  const upcoming = isPublishedStep(step) ? null : step;
  return (
    <div className="flex gap-3 rounded-xl border border-dashed p-3">
      {badge}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="font-medium text-muted-foreground">{upcoming?.upcoming}</span>
          <span className="flex items-center gap-1 rounded border px-1.5 font-mono text-[10px] leading-5 text-muted-foreground">
            <Clock aria-hidden className="size-3" />
            coming soon
          </span>
        </p>
        <p className="text-sm text-muted-foreground text-pretty">{upcoming?.blurb}</p>
        <p className="mt-1 text-xs text-muted-foreground text-pretty">Why here: {upcoming?.why}</p>
        {upcoming?.partly && (
          <p className="mt-1 text-xs text-pretty">
            The essentials are already in{" "}
            <Link href={upcoming.partly.href} className="underline underline-offset-4 hover:text-flow-primary">
              {upcoming.partly.title}
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  );
}
