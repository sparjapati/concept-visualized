"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/navigation-link";
import { useRouter } from "next/navigation";
import { ArrowRight, Home, Map } from "lucide-react";
import { Button } from "@/components/ui/button";
import { suggestConcepts, type PageRef } from "@/lib/not-found";
import { cn } from "@/lib/utils";

/** How long the page waits before it takes the reader home. */
const REDIRECT_SECONDS = 5;
const TICK_MILLIS = 1 * 1000;

const RING_RADIUS = 20;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The 404 page: says the page doesn't exist, suggests concepts that match the URL, and counts down to
 * the home page. A navigation countdown, not sim time, so a plain interval is right here. The count
 * pauses while the tab is hidden, and "Stay on this page" cancels it. Screen readers hear the
 * countdown once when it starts and once if it is cancelled, never every second.
 */
export function NotFoundBody({ pages }: { pages: PageRef[] }) {
  const router = useRouter();
  const [left, setLeft] = useState(REDIRECT_SECONDS);
  const [cancelled, setCancelled] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const homeLink = useRef<HTMLAnchorElement>(null);

  const cancel = () => {
    setCancelled(true);
    // The button disappears, so keyboard focus moves on to the next useful thing instead of the page start.
    homeLink.current?.focus();
  };

  useEffect(() => {
    // The URL is only known in the browser: the same 404.html answers every unknown path.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPath(window.location.pathname);
  }, []);

  useEffect(() => {
    if (cancelled) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setLeft((n) => Math.max(0, n - 1));
    }, TICK_MILLIS);
    return () => window.clearInterval(id);
  }, [cancelled]);

  useEffect(() => {
    if (!cancelled && left === 0) router.replace("/");
  }, [cancelled, left, router]);

  const suggestions = path ? suggestConcepts(path, pages) : [];
  const announcement = cancelled
    ? "Redirect cancelled. You can stay on this page."
    : path
      ? `Taking you to the home page in ${REDIRECT_SECONDS} seconds. Choose “Stay on this page” to cancel.`
      : "";

  return (
    <div className="mx-auto max-w-2xl space-y-8 py-6 sm:py-12">
      <header className="space-y-3">
        <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-flow-failure" />
          Error 404
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">This page doesn’t exist</h1>
        <p className="text-lg text-muted-foreground text-pretty">
          {path ? (
            <>
              Nothing lives at <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">{path}</code>. The
              link may be old, or the address may have a typo.
            </>
          ) : (
            "The link may be old, or the address may have a typo."
          )}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-4 rounded-2xl border p-4 sm:p-5">
        {!cancelled && (
          <div aria-hidden className="relative grid size-12 shrink-0 place-items-center">
            <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
              <circle cx="24" cy="24" r={RING_RADIUS} fill="none" strokeWidth="4" className="stroke-muted" />
              <circle
                cx="24"
                cy="24"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - left / REDIRECT_SECONDS)}
                className="stroke-flow-primary transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
              />
            </svg>
            <span className="font-mono text-lg font-semibold tabular-nums">{left}</span>
          </div>
        )}
        <p className="min-w-0 flex-1 text-sm text-pretty">
          {cancelled ? (
            "Staying here. Pick a page below whenever you’re ready."
          ) : (
            <>
              Taking you to the home page in{" "}
              <span className="font-mono tabular-nums">
                {left} second{left === 1 ? "" : "s"}
              </span>
              …
            </>
          )}
        </p>
        {!cancelled && (
          <Button variant="outline" onClick={cancel}>
            Stay on this page
          </Button>
        )}
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          ref={homeLink}
          href="/"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors outline-none hover:bg-primary/80 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Home aria-hidden className="size-4" />
          Go to the home page
        </Link>
        <Link
          href="/roadmap/"
          className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Map aria-hidden className="size-4" />
          See the roadmap
        </Link>
      </div>

      {suggestions.length > 0 && (
        <nav aria-labelledby="suggestions-heading" className="space-y-3">
          <h2 id="suggestions-heading" className="font-semibold">
            Were you looking for one of these?
          </h2>
          <ul className="grid gap-2">
            {suggestions.map((p) => (
              <li key={p.slug}>
                <Link
                  href={`/concepts/${p.slug}/`}
                  className={cn(
                    "group flex items-center justify-between gap-3 rounded-xl border px-4 py-3 font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  )}
                >
                  {p.title}
                  <ArrowRight aria-hidden className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
