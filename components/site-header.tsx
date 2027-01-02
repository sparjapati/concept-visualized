"use client";

import Link from "@/components/navigation-link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Map, Waypoints } from "lucide-react";
import { CommandPalette } from "@/components/command-palette";
import { ConceptSwitcher } from "@/components/concept-switcher";
import { SettingsMenu } from "@/components/settings-menu";
import { TrackSwitcher } from "@/components/track-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { nextHeaderHidden } from "@/lib/header-reveal";
import { indexedConcept } from "@/lib/site-index";
import { SITE_NAME } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The slug of the published concept page at `pathname`, or null anywhere else. */
function conceptSlugOf(pathname: string | null): string | null {
  const slug = pathname?.match(/^\/concepts\/([^/]+)\/?$/)?.[1];
  return slug && indexedConcept(slug) ? slug : null;
}

export function SiteHeader() {
  const pathname = usePathname();
  const slug = conceptSlugOf(pathname);
  const roadmap = pathname?.startsWith("/roadmap") ?? false;
  const track = slug ? indexedConcept(slug)!.track : null;
  const hidden = useHeaderHidden();
  const separator = (
    <span aria-hidden className="text-muted-foreground/50">
      /
    </span>
  );

  return (
    // Sticky, but it slides away while the reader scrolls down (so a page's main sim keeps its full height)
    // and comes back on any scroll up, or when something in it has keyboard focus.
    <header
      className={cn(
        "sticky top-0 z-40 border-b bg-background/90 backdrop-blur transition-transform duration-200 focus-within:translate-y-0 motion-reduce:transition-none",
        hidden && "-translate-y-full",
      )}
    >
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 max-[390px]:gap-1 max-[390px]:px-2">
        {/* The breadcrumb trail lives in the header: site / track / page (the page is the concept switcher). */}
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-3 max-[390px]:gap-1">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-md font-semibold max-sm:min-h-10 max-sm:min-w-10 max-sm:justify-center tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Waypoints aria-hidden className="size-5 text-flow-primary" />
            {/* On a concept or roadmap page the breadcrumb needs the room on phones, so the name shrinks to the mark. */}
            <span className={cn("truncate", (slug || roadmap) ? "sr-only sm:not-sr-only" : "max-[390px]:sr-only")}>{SITE_NAME}</span>
            {!slug && !roadmap && <span aria-hidden className="hidden max-[390px]:inline">Concepts</span>}
          </Link>
          {track && (
            <>
              <span className="hidden sm:contents">
                {separator}
                <TrackSwitcher current={track} />
              </span>
              {separator}
              <ConceptSwitcher currentSlug={slug!} />
            </>
          )}
          {roadmap && (
            <>
              {separator}
              <span aria-current="page" className="text-sm">
                Roadmap
              </span>
            </>
          )}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
          <CommandPalette currentId={slug ?? (roadmap ? "roadmap" : pathname === "/" ? "home" : undefined)} />
          <Link
            href="/roadmap/"
            aria-current={roadmap ? "page" : undefined}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground max-sm:size-10 max-sm:p-0 transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
              roadmap && "text-foreground",
            )}
          >
            <Map aria-hidden className="size-4" />
            <span className="sr-only sm:not-sr-only">Roadmap</span>
          </Link>
          <SettingsMenu />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

/**
 * Whether the sticky header is slid away. Also mirrored on <html data-header>, which sets --header-offset so
 * StickySim can sit just below the header while it shows.
 */
function useHeaderHidden(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    let prevY = window.scrollY;
    let current = false;
    root.dataset.header = "shown";
    const onScroll = () => {
      const y = window.scrollY;
      const next = nextHeaderHidden(current, prevY, y);
      prevY = y;
      if (next === current) return;
      current = next;
      root.dataset.header = next ? "hidden" : "shown";
      setHidden(next);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return hidden;
}
