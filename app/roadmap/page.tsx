import { GuidedPaths } from "@/components/guided-paths";
import type { Metadata } from "next";
import { ProgressLink } from "@/components/bookmarks";
import Link from "@/components/navigation-link";
import { ArrowRight, Clock } from "lucide-react";
import { PUBLISHED, TRACKS, getConcept } from "@/lib/concepts";
import { pageMetadata } from "@/lib/metadata";
import { ROADMAP, isPublishedStep, type RoadmapStep } from "@/lib/roadmap";
import { ResetProgress, StepBadge, TrackCompleted, CompletedNote } from "@/components/roadmap/progress";
import { cn } from "@/lib/utils";

export const metadata: Metadata = pageMetadata({
  title: "Roadmap",
  description: "Separate learning orders for system design, Java, Spring Boot and general computing topics.",
  path: "/roadmap/",
});

const total = ROADMAP.reduce((n, s) => n + s.steps.length, 0);
const live = ROADMAP.reduce((n, s) => n + s.steps.filter(isPublishedStep).length, 0);

/** Each track is its own roadmap: stages and step numbers start again at 1. */
const TRACK_ROADMAPS = TRACKS.map((track) => {
  const stages = ROADMAP.filter((s) => s.track === track.id);
  const firstNumber = stages.map((_, i) => stages.slice(0, i).reduce((n, s) => n + s.steps.length, 0) + 1);
  const steps = stages.flatMap((s) => s.steps);
  const liveSlugs = steps.filter(isPublishedStep).map((s) => s.slug).filter((slug) => PUBLISHED.has(slug));
  return { track, stages, firstNumber, total: steps.length, live: steps.filter(isPublishedStep).length, liveSlugs };
}).filter((t) => t.stages.length > 0);

export default function RoadmapPage() {
  return (
    <div className="space-y-16">
      <header className="max-w-3xl space-y-3">
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-primary" />
          Learning order
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Roadmaps</h1>
        <p className="text-lg text-muted-foreground text-pretty sm:text-xl">
          One roadmap per track, each in an order that builds: every stage leans on the ones before it. Pick a track, work
          down the list, or jump to what you need.
        </p>
        <div><ProgressLink /></div>
        <nav aria-label="Tracks" className="flex flex-wrap gap-2 pt-1">
          {TRACK_ROADMAPS.map(({ track, live, total }) => (
            <a
              key={track.id}
              href={`#${track.id}`}
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {track.title}
              <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">
                {live < total ? `${live}/${total}` : total}
              </span>
            </a>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm text-muted-foreground">A tick marks each concept you’ve completed in this browser.</p>
          <ResetProgress />
        </div>
        {/* Only while some topics are still to come; once every one has a page there is nothing to track. */}
        {live < total && (
          <>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono tabular-nums text-foreground">{live}</span> of {total} topics have an interactive page so
              far; the rest are marked coming soon.
            </p>
            <div aria-hidden className="h-1.5 max-w-md overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-flow-primary" style={{ width: `${(live / total) * 100}%` }} />
            </div>
          </>
        )}
      </header>
      <GuidedPaths />

      {TRACK_ROADMAPS.map(({ track, stages, firstNumber, live, total, liveSlugs }) => (
        <section key={track.id} id={track.id} aria-labelledby={`${track.id}-heading`} className="scroll-mt-20 space-y-8">
          <div className="space-y-1 border-b pb-3">
            <h2 id={`${track.id}-heading`} className="flex items-baseline gap-3 text-2xl font-semibold tracking-tight">
              {track.title}
              <span className="font-mono text-sm font-normal text-muted-foreground tabular-nums">
                {live < total ? `${live} of ${total} live` : `${total} topics`}
              </span>
            </h2>
            <p className="text-sm text-muted-foreground text-pretty">{track.blurb}</p>
            <TrackCompleted slugs={liveSlugs} />
          </div>
          <ol className="space-y-10">
            {stages.map((stage, i) => (
              <li key={stage.title} className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-8">
                <div className="space-y-1">
                  <p className="font-mono text-xs font-medium tracking-widest text-flow-primary uppercase">Stage {i + 1}</p>
                  <h3 className="text-xl font-semibold tracking-tight">{stage.title}</h3>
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
        </section>
      ))}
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
        prefetch={false}
        href={`/concepts/${c.slug}/`}
        className="group flex gap-3 rounded-xl p-3 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <StepBadge slug={c.slug} number={number} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="font-medium">
              {c.title}
              <CompletedNote slug={c.slug} />
            </span>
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
