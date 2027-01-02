"use client";

import { BackupControls } from "./backup-controls";
import { GuidedPaths } from "@/components/guided-paths";
import { ContinueLearning, NotesList } from "@/components/learning";
import Link from "@/components/navigation-link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { BookmarkButton } from "@/components/bookmarks";
import { useBookmarks, useCompletedConcepts } from "@/hooks/use-completed-concepts";
import { CONCEPT_INDEX, indexedConcept, indexedTrackTitle, TRACK_INDEX } from "@/lib/site-index";
import { countCompleted } from "@/lib/completed-concepts";

export function Dashboard({ order }: { order: string[] }) {
  const completed = useCompletedConcepts();
  const saved = useBookmarks();
  const done = CONCEPT_INDEX.filter(c => completed.has(c.slug));
  const library = [...saved].reverse().filter(slug => indexedConcept(slug));
  const percent = Math.round(100 * done.length / CONCEPT_INDEX.length);

  return (
    <div className="space-y-9">
      <header className="space-y-2">
        <h1 className="text-4xl font-semibold tracking-tight">My progress</h1>
        <p className="text-sm text-muted-foreground">Mark a concept complete at the end of its page. Progress and bookmarks stay in this browser.</p>
        <BackupControls />
      </header>
      <ContinueLearning />
      <section aria-label="Overall progress" className="rounded-2xl border bg-flow-primary/5 p-5 sm:p-7">
        <div className="flex items-baseline justify-between gap-3">
          <p><strong className="text-3xl tabular-nums">{done.length}</strong> of {CONCEPT_INDEX.length} completed</p>
          <span className="font-mono text-xl">{percent}%</span>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-foreground/10">
          <div className="h-full bg-flow-primary" style={{ width: percent + "%" }} />
        </div>
        <div className="mt-5 flex flex-wrap gap-x-6 text-sm font-medium">
          <a className="inline-flex min-h-11 items-center hover:underline" href="#bookmarks">Bookmarks ({library.length})</a>
          <a className="inline-flex min-h-11 items-center hover:underline" href="#completed">Completed ({done.length})</a>
          <a className="inline-flex min-h-11 items-center hover:underline" href="#notes">My notes</a>
          <Link className="inline-flex min-h-11 items-center gap-2 hover:underline" href="/roadmap/" prefetch={false}>Roadmap <ArrowRight aria-hidden className="size-4" /></Link>
        </div>
      </section>
      <GuidedPaths />
      <section aria-labelledby="tracks">
        <h2 id="tracks" className="mb-4 text-xl font-semibold">Next in each track</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {TRACK_INDEX.map(track => {
            const slugs = order.filter(slug => indexedConcept(slug)?.track === track.id);
            const count = countCompleted(slugs, completed);
            const next = slugs.find(slug => !completed.has(slug));
            return (
              <article key={track.id} className="rounded-xl border p-5">
                <div className="flex justify-between gap-2">
                  <h3 className="font-semibold">{track.title}</h3>
                  <span className="font-mono text-sm tabular-nums">{count} / {slugs.length}</span>
                </div>
                <div className="mt-3 mb-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-flow-success" style={{ width: 100 * count / (slugs.length || 1) + "%" }} />
                </div>
                {next ? (
                  <Link href={`/concepts/${next}/`} prefetch={false} className="flex min-h-11 items-center justify-between gap-2 text-sm hover:underline">
                    {indexedConcept(next)?.title}<ArrowRight aria-hidden className="size-4 shrink-0" />
                  </Link>
                ) : <p className="py-3 text-sm">Track complete</p>}
              </article>
            );
          })}
        </div>
      </section>
      <ConceptList id="bookmarks" title="Bookmarks" slugs={library} empty="Use the bookmark icon on a concept to save it here." />
      <NotesList />
      <ConceptList id="completed" title="Completed" slugs={done.map(c => c.slug)} empty="Your completed concepts will appear here." />
    </div>
  );
}

function ConceptList({ id, title, slugs, empty }: { id: string; title: string; slugs: string[]; empty: string }) {
  const completed = useCompletedConcepts();
  return (
    <section id={id} aria-labelledby={id + "-title"} className="scroll-mt-20">
      <h2 id={id + "-title"} className="mb-3 text-xl font-semibold">{title} <span className="font-mono text-sm text-muted-foreground">{slugs.length}</span></h2>
      {!slugs.length && <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">{empty} <Link href="/" className="underline">Browse concepts</Link></p>}
      <ul className="divide-y">
        {slugs.map(slug => {
          const concept = indexedConcept(slug)!;
          return (
            <li key={slug} className="flex items-center justify-between gap-2">
              <Link href={`/concepts/${slug}/`} prefetch={false} className="flex-1 py-3 hover:underline">
                <span className="block text-xs text-muted-foreground">{indexedTrackTitle(concept.track)}</span>
                <span className="font-medium">{concept.title}</span>
                {completed.has(slug) && <CircleCheck aria-label="Completed" className="ml-2 inline size-4 text-flow-success" />}
              </Link>
              <BookmarkButton compact slug={slug} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
