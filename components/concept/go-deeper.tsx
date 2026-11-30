import { ArrowUpRight, BookOpen } from "lucide-react";
import { noteUrl, type Concept } from "@/lib/concepts";

/** Link to the full markdown note behind a concept page. */
export function GoDeeper({ concept }: { concept: Concept }) {
  return (
    <aside
      aria-labelledby="go-deeper-heading"
      className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
    >
      <div className="flex gap-3">
        <BookOpen aria-hidden className="mt-0.5 size-5 shrink-0 text-flow-primary" />
        <div className="space-y-1">
          <h2 id="go-deeper-heading" className="font-semibold">
            Go deeper
          </h2>
          <p className="text-sm text-muted-foreground text-pretty">
            This page covers the core idea. The full written note on {concept.title} goes further,
            with code, trade-offs and the parts left out here.
          </p>
        </div>
      </div>
      <a
        href={noteUrl(concept)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border bg-background px-3 py-2 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:self-auto"
      >
        Read the full note
        <ArrowUpRight aria-hidden className="size-4" />
        <span className="sr-only">(opens GitHub in a new tab)</span>
      </a>
    </aside>
  );
}
