import { cn } from "@/lib/utils";
import { CompletionCheck } from "./completion-check";

/**
 * An anchor-linkable section of a concept page; `id` is the URL fragment. An h2 by default; pass
 * `level={3}` when the page groups sections under its own h2s (e.g. chapters). The look is the same.
 * `data-toc` lists it in the page's "On this page" contents (PageContents). The page's "Key takeaways" section
 * (id "key-takeaways" or "takeaways") gets the "Mark this concept as completed" box just after it.
 */
export function Section({
  id,
  title,
  children,
  className,
  level = 2,
  collapsible = title.startsWith("Deep dive:"),
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  className?: string;
  level?: 2 | 3;
  /** Opt in for supplementary material, or use false to keep a deep dive expanded. */
  collapsible?: boolean;
}) {
  const headingId = `${id}-heading`;
  const Heading = level === 3 ? "h3" : "h2";
  const body = (
    <div className="space-y-4 leading-7 text-foreground/90 [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_code]:font-mono [&_:not(pre)>code]:text-[0.875em]">
      {children}
    </div>
  );
  if (collapsible) {
    return (
      <section id={id} aria-labelledby={headingId} data-toc className={cn("scroll-mt-20 rounded-xl border", className)}>
        <details data-deep-dive>
          <summary className="cursor-pointer rounded-xl p-4 marker:text-flow-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <Heading id={headingId} className="inline text-lg font-semibold tracking-tight">{title}</Heading>
          </summary>
          <div className="border-t p-4 sm:p-5">
            <a href={`#${id}`} aria-label={`Link to section: ${title}`} className="mb-3 inline-block text-sm underline">Link to section</a>
            {body}
          </div>
        </details>
      </section>
    );
  }
  return (
    <>
      <section
        id={id}
        aria-labelledby={headingId}
        data-toc
        className={cn("scroll-mt-20 space-y-4", className)}
      >
        {/* The heading stays a plain heading for screen readers; the "#" beside it is its own small link to the section. */}
        <div className="group flex items-baseline gap-2">
          <Heading
            id={headingId}
            className="text-2xl font-semibold tracking-tight text-balance"
          >
            {title}
          </Heading>
          <a
            href={`#${id}`}
            aria-label={`Link to section: ${title}`}
            className="rounded-sm px-1 text-xl text-muted-foreground opacity-0 transition-opacity outline-none group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
          >
            #
          </a>
        </div>
        {body}
      </section>
      {(id === "key-takeaways" || id === "takeaways") && <CompletionCheck placement="section" />}
    </>
  );
}
