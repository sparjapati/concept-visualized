"use client";

import Link from "@/components/navigation-link";
import { useEffect, useSyncExternalStore } from "react";
import { ArrowRight, NotebookPen, History } from "lucide-react";
import { CONCEPT_INDEX, indexedConcept } from "@/lib/site-index";

import { recentKey, noteKey, type Backup } from "@/lib/backup";
import { bookmarks, completedConcepts, solved } from "@/lib/completed-concepts";
const unsaved = new Map<string, string>();
const changed = "sdv:learning-change";

function read(key: string) {
  if (unsaved.has(key)) return unsaved.get(key)!;
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener("storage", update);
  window.addEventListener("pageshow", update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener("storage", update);
    window.removeEventListener("pageshow", update);
  };
}

const empty = () => "";
const lastConcept = () => read(recentKey);

export function ContinueLearning() {
  const slug = useSyncExternalStore(subscribe, lastConcept, empty);
  const concept = indexedConcept(slug);
  if (!concept) return null;
  return (
    <Link href={`/concepts/${slug}/`} prefetch={false}
      className="flex items-center gap-3 rounded-xl border bg-flow-primary/5 p-4 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
      <History aria-hidden className="size-5 shrink-0 text-flow-primary" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-muted-foreground">Continue learning</span>
        <span className="block font-semibold [overflow-wrap:anywhere]">{concept.title}</span>
      </span>
      <ArrowRight aria-hidden className="size-4 shrink-0" />
    </Link>
  );
}

export function LearningTools({ slug }: { slug: string }) {
  useEffect(() => {
    const remember = () => write(recentKey, slug);
    remember();
    window.addEventListener("pageshow", remember);
    return () => window.removeEventListener("pageshow", remember);
  }, [slug]);
  const key = noteKey(slug);
  const text = useSyncExternalStore(subscribe, () => read(key), empty);
  const failed = useSyncExternalStore(subscribe, () => unsaved.has(key), () => false);
  return (
    <div className="max-w-3xl rounded-xl border bg-card px-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <label htmlFor="personal-note" className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <NotebookPen aria-hidden className="size-4 text-flow-primary" /> My notes
        </label>
        <Link href="/progress/#notes" prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium hover:underline">
          All notes <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <textarea id="personal-note" rows={2} value={text} aria-describedby="save-status"
        placeholder="What do you want to remember?"
        onChange={e => write(key, e.currentTarget.value)}
        className="block min-h-20 w-full scroll-mt-32 resize-y rounded-lg border bg-background p-3 text-base focus-visible:ring-2 focus-visible:ring-ring" />
      <p id="save-status" role="status" className="py-2 text-xs text-muted-foreground">
        {failed ? "Storage unavailable. Changes only last in this tab." : text ? "Saved in this browser" : "Autosaves in this browser"}
      </p>
    </div>
  );
}

const notedSlugs = () => CONCEPT_INDEX.filter(c => read(noteKey(c.slug)).trim()).map(c => c.slug).join(",");

export function NotesList() {
  const keys = useSyncExternalStore(subscribe, notedSlugs, empty);
  return (
    <section id="notes" aria-labelledby="notes-title" className="scroll-mt-20">
      <h2 id="notes-title" className="mb-3 text-xl font-semibold">My notes</h2>
      {keys ? <ul className="divide-y">{keys.split(",").map(slug => <NoteRow key={slug} slug={slug} />)}</ul>
        : <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">Write a note on any concept page to find it here.</p>}
    </section>
  );
}

function NoteRow({ slug }: { slug: string }) {
  const text = useSyncExternalStore(subscribe, () => read(noteKey(slug)), empty);
  return (
    <li>
      <Link href={`/concepts/${slug}/#personal-note`} prefetch={false} className="group block py-4">
        <span className="font-medium group-hover:underline">{indexedConcept(slug)?.title}</span>
        <span className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{text}</span>
      </Link>
    </li>
  );
}

export function learningBackup(): Backup {
  const notes = Object.fromEntries(CONCEPT_INDEX.map(({slug}) => [slug, read(noteKey(slug))]).filter(([,value]) => value));
  return { version: 1, completed: [...completedConcepts.get()], bookmarks: [...bookmarks.get()],
    solved: [...solved.get()], notes, recent: lastConcept() || null };
}

export function refreshLearning() {
  completedConcepts.reload();
  bookmarks.reload();
  solved.reload();
  window.dispatchEvent(new Event(changed));
}
