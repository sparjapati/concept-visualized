"use client";

import Link from "@/components/navigation-link";
import { useCompletedConcepts, useSolved } from "@/hooks/use-completed-concepts";
import { challenges, paths, pathProgress } from "@/lib/paths";
import { indexedConcept } from "@/lib/site-index";

function Step({ slug, prefix }: { slug: string; prefix: string }) {
  return <Link prefetch={false} href={`/concepts/${slug}/`} className="inline-flex min-h-11 items-center text-sm hover:underline">
    {prefix} {indexedConcept(slug)?.title}
  </Link>;
}

export function PathNext({ slug }: { slug: string }) {
  const done = useCompletedConcepts();
  const path = paths.find(p => p.stages.some(stage => stage.steps.includes(slug)));
  if (!path || !done.has(slug)) return null;
  const { next } = pathProgress(path, done);
  return <div className="mt-3 border-t pt-3 text-sm">
    <Link href="/roadmap/#paths" className="font-semibold hover:underline">{path.title}</Link>
    <div>{next ? <Step slug={next} prefix="Up next →" /> : "Path complete ✓"}</div>
  </div>;
}

export function GuidedPaths() {
  const done = useCompletedConcepts();
  const wins = useSolved();
  return <section id="paths" className="scroll-mt-20 space-y-4">
    <h2 className="text-2xl font-semibold tracking-tight">Guided paths</h2>
    <p className="text-sm text-muted-foreground">Pick a goal. Mark each lesson complete to advance through the milestones.</p>
    <div className="grid gap-4 lg:grid-cols-3">
      {paths.map(path => {
        const { steps, count, next } = pathProgress(path, done);
        return <article key={path.title} className="rounded-xl border p-5">
          <h3 className="font-semibold">{path.title}</h3>
          <p className="my-2 text-sm text-muted-foreground">Prerequisite · {path.prerequisite}</p>
          <div className="flex items-center gap-3 text-xs">
            <progress aria-label={path.title} className="h-2 w-0 flex-1 accent-[var(--flow-success)]" value={count} max={steps.length} />
            {count} / {steps.length}
          </div>
          <div className="my-3 font-medium text-flow-primary">{next ? <Step slug={next} prefix={count ? "Resume →" : "Start →"} /> : "Path complete ✓"}</div>
          <details className="border-t">
            <summary className="cursor-pointer py-3 text-sm">View milestones</summary>
            {path.stages.map((stage,i) => <div key={stage.goal}>
              <h4 className="text-sm font-semibold">{i+1}. {stage.goal} {stage.steps.every(s => done.has(s)) && "✓"}</h4>
              <ol>{stage.steps.map(s => <li key={s}><Step slug={s} prefix={done.has(s) ? "✓" : "○"} /></li>)}</ol>
            </div>)}
          </details>
        </article>;
      })}
    </div>
    <h3 className="pt-3 font-semibold">Simulation challenges</h3>
    <div className="grid gap-3 sm:grid-cols-3">{Object.entries(challenges).map(([slug,title]) =>
      <Link key={slug} prefetch={false} className="rounded-xl border p-4 text-sm hover:bg-muted" href={`/concepts/${slug}/#challenge`}>
        <span className="block text-xs text-muted-foreground">{wins.has(slug) ? "Solved ✓" : indexedConcept(slug)?.title}</span>
        {title} →
      </Link>)}</div>
  </section>;
}
