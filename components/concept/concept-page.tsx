import { Challenge } from "@/components/challenge";
import { challengeFor } from "@/lib/challenge";
import { BookmarkButton, ProgressLink } from "@/components/bookmarks";
import { LearningTools } from "@/components/learning";
import { QuickQuiz } from "./quick-quiz";
import { quizzes } from "@/lib/quizzes";
import Link from "@/components/navigation-link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getConcept, PUBLISHED, trackTitle } from "@/lib/concepts";
import { roadmapPosition } from "@/lib/roadmap";
import { PageContents } from "./page-contents";
import { CompletionCheck } from "./completion-check";

/**
 * Shared frame of every concept page: title and tagline, the page's content, the "mark as completed" box (unless
 * the content already placed it), links to related published concepts,
 * then the previous and next steps in the track's learning order.
 */
export function ConceptPage({ slug, children }: { slug: string; children: React.ReactNode }) {
  const lab = challengeFor(slug);
  const concept = getConcept(slug);
  const related = concept.related.filter((s) => PUBLISHED.has(s)).map(getConcept);
  const position = roadmapPosition(slug, PUBLISHED);
  const previous = position?.previous ? getConcept(position.previous) : null;
  const next = position?.next ? getConcept(position.next) : null;

  return (
    <article className="space-y-12">
      <header className="max-w-3xl space-y-3">
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-primary" />
          {concept.area}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{concept.title}</h1>
        <p className="text-lg text-muted-foreground text-pretty sm:text-xl">{concept.tagline}</p>
        <div className="flex flex-wrap items-center gap-3">
          <BookmarkButton slug={slug} />
          <a href="#personal-note" className="inline-flex min-h-11 items-center text-sm font-medium hover:underline">My notes</a>
          <a href="#quick-quiz" className="inline-flex min-h-11 items-center text-sm font-medium hover:underline">Quick quiz</a>
          {lab && <a href="#challenge" className="inline-flex min-h-11 items-center text-sm font-medium hover:underline">Challenge</a>}
          <ProgressLink />
        </div>
        <div className="pt-2">
          <PageContents />
        </div>
      </header>

      {children}

      {lab && <Challenge key={slug} slug={slug} lab={lab} />}
      <QuickQuiz key={slug} pairs={quizzes[slug]} />
      <LearningTools slug={slug} />

      {/* Hidden by CSS on pages whose "Key takeaways" section already shows it. */}
      <CompletionCheck placement="end" />

      {related.length > 0 && (
        <nav aria-labelledby="related-heading" className="space-y-3 border-t pt-8">
          <h2 id="related-heading" className="font-semibold">
            Related concepts
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {related.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/concepts/${c.slug}/`}
                  className="group flex h-full items-start justify-between gap-3 rounded-xl border p-4 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span>
                    <span className="block font-medium">{c.title}</span>
                    <span className="block text-sm text-muted-foreground">{c.tagline}</span>
                  </span>
                  <ArrowRight aria-hidden className="mt-0.5 size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {position && (
        <nav aria-label="Learning order" className="space-y-3 border-t pt-8">
          <p className="text-center text-sm text-muted-foreground">
            <Link href={`/roadmap/#${position.track}`} className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
              Step <span className="font-mono tabular-nums text-foreground">{position.step}</span> of{" "}
              <span className="font-mono tabular-nums">{position.total}</span> in the {trackTitle(position.track)} roadmap
            </Link>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {previous ? (
              <Link
                href={`/concepts/${previous.slug}/`}
                rel="prev"
                className="group flex items-center gap-3 rounded-xl border p-4 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <ArrowLeft aria-hidden className="size-4 shrink-0 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none" />
                <span className="min-w-0">
                  <span className="block text-xs text-muted-foreground">Previous step</span>
                  <span className="block font-medium">{previous.title}</span>
                </span>
              </Link>
            ) : (
              <span aria-hidden className="hidden sm:block" />
            )}
            {next && (
              <Link
                href={`/concepts/${next.slug}/`}
                rel="next"
                className="group flex items-center justify-end gap-3 rounded-xl border p-4 text-right transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="min-w-0">
                  <span className="block text-xs text-muted-foreground">Next step</span>
                  <span className="block font-medium">{next.title}</span>
                </span>
                <ArrowRight aria-hidden className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
            )}
          </div>
        </nav>
      )}
    </article>
  );
}
