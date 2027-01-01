"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ListIcon } from "lucide-react";
import { contentsCount, nestContents, type ContentsEntry, type ContentsHeading } from "@/lib/page-contents";

/** Every element marked `data-toc` (each `Section`, and a page's own chapter headings) with an id, titled by its first h2/h3. */
function readHeadings(article: Element): ContentsHeading[] {
  return [...article.querySelectorAll<HTMLElement>("[data-toc][id]")].flatMap((el) => {
    const heading = el.querySelector("h2, h3");
    const title = heading?.textContent?.replace(/\s+/g, " ").trim();
    return heading && title ? [{ id: el.id, title, level: heading.tagName === "H2" ? (2 as const) : (3 as const) }] : [];
  });
}

/**
 * The collapsible "On this page" list at the top of a concept page, built from its sections on mount. It stays
 * collapsed until opened on every screen size, so it never pushes the page down or covers the main sim beside the
 * prose; the server renders the closed box, so hydrating it moves nothing. Jumps land below the sticky header
 * through each section's `scroll-mt-20`.
 */
export function PageContents() {
  const ref = useRef<HTMLDetailsElement>(null);
  const [entries, setEntries] = useState<ContentsEntry[]>([]);

  useEffect(() => {
    const article = ref.current?.closest("article");
    // The sections only exist in the rendered DOM, so the list is filled in after mount (inside the closed box).
    if (article) setEntries(nestContents(readHeadings(article)));
  }, []);

  useEffect(() => {
    function reveal(hash: string) {
      const target = document.getElementById(hash.slice(1));
      const panel = target?.querySelector<HTMLDetailsElement>(":scope > details[data-deep-dive]") ??
        target?.closest<HTMLDetailsElement>("details[data-deep-dive]");
      if (panel && !panel.open) {
        panel.open = true;
        target?.scrollIntoView();
      }
    }
    const onHash = () => reveal(location.hash);
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (link && link.origin === location.origin && link.pathname === location.pathname) reveal(link.hash);
    }
    onHash();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);

  const link =
    "rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

  return (
    <details ref={ref} className="group rounded-xl ring-1 ring-foreground/10">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ListIcon aria-hidden className="size-4 text-muted-foreground" />
        On this page
        {entries.length > 0 && (
          <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">
            {contentsCount(entries)}
          </span>
        )}
        <ChevronDown aria-hidden className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <nav aria-label="On this page" className="border-t px-4 py-3">
        <ol className="gap-8 space-y-1.5 text-sm sm:columns-2">
          {entries.map((e) => (
            <li key={e.id} className="break-inside-avoid">
              <a href={`#${e.id}`} className={link}>
                {e.title}
              </a>
              {e.children.length > 0 && (
                <ol className="mt-1.5 mb-2.5 space-y-1.5 border-l pl-3">
                  {e.children.map((c) => (
                    <li key={c.id}>
                      <a href={`#${c.id}`} className={link}>
                        {c.title}
                      </a>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}
