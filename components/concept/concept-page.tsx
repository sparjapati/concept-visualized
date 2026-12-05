import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { getConcept, PUBLISHED, trackTitle } from "@/lib/concepts";

/** Shared frame of every concept page: title and tagline, the page's content, then links to related published concepts. */
export function ConceptPage({ slug, children }: { slug: string; children: React.ReactNode }) {
  const concept = getConcept(slug);
  const related = concept.related.filter((s) => PUBLISHED.has(s)).map(getConcept);

  return (
    <article className="space-y-12">
      <header className="max-w-3xl space-y-3">
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: trackTitle(concept.track), href: `/#${concept.track}` },
            { label: concept.title },
          ]}
        />
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-primary" />
          {concept.area}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{concept.title}</h1>
        <p className="text-lg text-muted-foreground text-pretty sm:text-xl">{concept.tagline}</p>
      </header>

      {children}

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
    </article>
  );
}
