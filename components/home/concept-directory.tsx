"use client";

import { useConceptPrefetch } from "@/hooks/use-concept-prefetch";

import { BookmarkButton } from "@/components/bookmarks";
import Link from "@/components/navigation-link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronDown, MousePointerClick, SearchIcon, XIcon } from "lucide-react";
import type { ConceptArea, Track } from "@/lib/concepts";
import { search, searchEntries } from "@/lib/search";
import { CONCEPT_INDEX, TRACK_INDEX, type IndexedConcept } from "@/lib/site-index";
import { cn } from "@/lib/utils";

/** Cards each track shows before its "Show all" button. */
export const PREVIEW_COUNT = 6;

/** A track's concepts grouped by area (areas in catalogue order), flattened in that order. */
function trackGroups(track: Track) {
  const concepts = CONCEPT_INDEX.filter((c) => c.track === track);
  const areas = [...new Set(concepts.map((c) => c.area))] as ConceptArea[];
  const ordered = areas.flatMap((a) => concepts.filter((c) => c.area === a));
  return { areas, ordered };
}

const TRACK_GROUPS = TRACK_INDEX.map((track) => ({ track, ...trackGroups(track.id) }));
const CONCEPT_ENTRIES = searchEntries().filter((e) => e.kind === "concept");

/**
 * The home page's catalogue: one section per track, each showing its first few cards with a "Show all" button,
 * and a filter box above that searches every concept (lib/search). Every card is in the static HTML; the
 * collapsed ones are only `hidden`, so the first render matches the server's and nothing shifts on hydration.
 */
export function ConceptDirectory() {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<Track>>(new Set());
  const inputId = useId();
  const filtering = query.trim() !== "";
  const matches = useMemo(() => (filtering ? new Set(search(query, CONCEPT_ENTRIES).map((e) => e.id)) : null), [filtering, query]);

  const firstMatch = matches?.values().next().value;
  useConceptPrefetch(firstMatch && query.trim().length >= 3 ? `/concepts/${firstMatch}/` : null);

  return (
    <div className="space-y-10 sm:space-y-14">
      {/* Without JavaScript the "Show all" buttons can't work, so every card shows. */}
      <noscript>
        <style>{"li[data-collapsed-card]{display:list-item!important}section[data-collapsed-card]{display:flex!important}[data-show-all]{display:none!important}"}</style>
      </noscript>
      <div className="max-w-md space-y-1.5">
        <label htmlFor={inputId} className="text-sm font-medium">
          Filter concepts
        </label>
        <div className="flex items-center gap-2 rounded-lg px-3 ring-1 ring-foreground/15 focus-within:ring-3 focus-within:ring-ring/50">
          <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            id={inputId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            placeholder={`Search all ${CONCEPT_INDEX.length} by name or topic`}
            autoComplete="off"
            spellCheck={false}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
          />
          {filtering && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear filter"
              className="-mr-1.5 flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <XIcon aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {matches && (matches.size === 0 ? "No concepts match." : `${matches.size} concept${matches.size === 1 ? "" : "s"} match.`)}
        </p>
      </div>

      {TRACK_GROUPS.map((group) => (
        <TrackSection
          key={group.track.id}
          {...group}
          matches={matches}
          expanded={expanded.has(group.track.id)}
          onToggle={() =>
            setExpanded((prev) => {
              const next = new Set(prev);
              if (!next.delete(group.track.id)) next.add(group.track.id);
              return next;
            })
          }
        />
      ))}
    </div>
  );
}

function TrackSection({
  track,
  areas,
  ordered,
  matches,
  expanded,
  onToggle,
}: (typeof TRACK_GROUPS)[number] & { matches: ReadonlySet<string> | null; expanded: boolean; onToggle: () => void }) {
  const listId = useId();
  const firstHidden = useRef<HTMLAnchorElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const justToggled = useRef(false);
  const preview = new Set(ordered.slice(0, PREVIEW_COUNT).map((c) => c.slug));
  const collapsible = ordered.length > PREVIEW_COUNT;
  // Filtering shows every match, whatever the track's collapsed state.
  const visible = (c: IndexedConcept) => (matches ? matches.has(c.slug) : expanded || preview.has(c.slug));
  const shown = ordered.filter(visible).length;
  // The areas with no card in the preview, named beside the button so the collapsed list doesn't hide what's there.
  const moreAreas = areas.filter((a) => !ordered.some((c) => c.area === a && preview.has(c.slug)));

  // After "Show all", focus moves to the first card that just appeared; after "Show fewer", the button stays in view.
  useEffect(() => {
    if (!justToggled.current) return;
    justToggled.current = false;
    if (expanded) firstHidden.current?.focus();
    else toggle.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  return (
    <section id={track.id} aria-labelledby={`${track.id}-heading`} hidden={matches !== null && shown === 0} className="scroll-mt-20 space-y-5 sm:space-y-6">
      <div className="space-y-1 border-b pb-3">
        <h2 id={`${track.id}-heading`} className="flex items-baseline gap-3 text-2xl font-semibold tracking-tight">
          {track.title}
          <span className="font-mono text-sm font-normal text-muted-foreground tabular-nums">{ordered.length}</span>
        </h2>
        <p className="text-sm text-muted-foreground text-pretty">{track.blurb}</p>
      </div>
      {ordered.length === 0 ? (
        <Link
          prefetch={false}
          href={`/roadmap/#${track.id}`}
          className="group flex items-center justify-between gap-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Pages coming soon. See what is planned on the {track.title} roadmap.
          <ArrowRight aria-hidden className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </Link>
      ) : (
        <>
          <div id={listId} className="space-y-6 sm:space-y-10">
            {/* Every area gets a full-width row with its cards two across, so a long area never sits beside a short one. */}
            {areas.map((area) => {
              const cards = ordered.filter((c) => c.area === area);
              const areaShown = cards.some(visible);
              return (
                <section key={area} aria-label={area} hidden={!areaShown} data-collapsed-card={areaShown ? undefined : ""} className="flex flex-col gap-3">
                  <h3 className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">{area}</h3>
                  <ul className="grid gap-x-6 gap-y-3 sm:gap-y-4 md:grid-cols-2">
                    {cards.map((c) => {
                      const isShown = visible(c);
                      const isFirstHidden = c.slug === ordered[PREVIEW_COUNT]?.slug;
                      return (
                        <li key={c.slug} hidden={!isShown} data-collapsed-card={isShown ? undefined : ""}>
                          <div className="relative h-full">
                            <ConceptCard concept={c} linkRef={isFirstHidden ? firstHidden : undefined} />
                            <div className="absolute top-1.5 right-1.5">
                              <BookmarkButton slug={c.slug} compact />
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          {collapsible && !matches && (
            <div data-show-all className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <button
                ref={toggle}
                type="button"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => {
                  justToggled.current = true;
                  onToggle();
                }}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ring-1 ring-foreground/15 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {expanded ? "Show fewer" : `Show all ${ordered.length} ${track.title} concepts`}
                <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} />
              </button>
              {!expanded && moreAreas.length > 0 && (
                <span className="text-sm text-muted-foreground text-pretty">Also: {moreAreas.join(", ")}</span>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ConceptCard({ concept, linkRef }: { concept: IndexedConcept; linkRef?: React.Ref<HTMLAnchorElement> }) {
  return (
    <Link
      prefetch={false}
      ref={linkRef}
      href={`/concepts/${concept.slug}/`}
      className="group flex h-full flex-col gap-4 rounded-xl bg-card p-4 text-card-foreground ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
    >
      <span className="space-y-1 sm:space-y-1.5">
        <span className="flex items-center pr-9">
          <span className="font-semibold tracking-tight sm:text-lg">{concept.title}</span>
        </span>
        <span className="block text-sm text-muted-foreground text-pretty">{concept.tagline}</span>
      </span>
      {/* Phones get the compact card: title and tagline only. */}
      <span className="mt-auto flex gap-2 border-t pt-3 text-sm text-pretty max-sm:hidden">
        <MousePointerClick aria-hidden className="mt-0.5 size-4 shrink-0 text-flow-primary" />
        <span>
          <span className="sr-only">Try it: </span>
          {concept.tryIt}
        </span>
      </span>
    </Link>
  );
}
