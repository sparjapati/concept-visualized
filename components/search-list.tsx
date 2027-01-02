"use client";

import { useConceptPrefetch } from "@/hooks/use-concept-prefetch";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState, useTransition, type Ref } from "react";
import { CheckIcon, GaugeIcon, LoaderCircleIcon, MonitorIcon, MoonIcon, RotateCcwIcon, SearchIcon, SettingsIcon, SunIcon, type LucideIcon } from "lucide-react";
import type { Track } from "@/lib/concepts";
import { GROUP_LABELS, groupedResults, search, searchEntries, type Group, type SearchEntry } from "@/lib/search";
import { cn } from "@/lib/utils";

const ACTION_ICONS: Record<string, LucideIcon> = {
  "theme-light": SunIcon,
  "theme-dark": MoonIcon,
  "theme-system": MonitorIcon,
  "resume-toggle": RotateCcwIcon,
  "open-settings": SettingsIcon,
  "speed-0.25": GaugeIcon,
  "speed-0.5": GaugeIcon,
  "speed-1": GaugeIcon,
  "speed-2": GaugeIcon,
};

const row = "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none";

/**
 * A search box over the site’s pages with a keyboard-navigable result list (↑ ↓ to move, Enter to
 * open), shared by the header’s concept switcher and the ⌘K palette. `onNavigate` lets the
 * surrounding popover or dialog close itself; `currentId` marks (and first highlights) the page
 * being viewed.
 */
export function SearchList({
  inputRef,
  onNavigate,
  currentId,
  placeholder = "Search concepts…",
  listClassName,
  conceptsOnly = false,
  actions = [],
  onAction,
  startAtCurrent = true,
  track,
  items,
}: {
  inputRef?: Ref<HTMLInputElement>;
  onNavigate: () => void;
  currentId?: string;
  placeholder?: string;
  listClassName?: string;
  /** Leave out Home and the Roadmap. */
  conceptsOnly?: boolean;
  /** Actions (theme, settings) searched alongside the pages, run through `onAction`. */
  actions?: SearchEntry[];
  onAction?: (id: string) => void;
  /** Open with the current page highlighted and scrolled into view, rather than the first row. */
  startAtCurrent?: boolean;
  /** Only this track's concepts. */
  track?: Track;
  /** Search these entries instead of the site's pages (e.g. the tracks). */
  items?: SearchEntry[];
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  // Actions first, so an empty query shows what the palette can do before the long list of pages.
  const entries = useMemo(
    () =>
      items ?? [
        ...actions,
        ...searchEntries().filter((e) => (!conceptsOnly || e.kind === "concept") && (!track || e.track === track)),
      ],
    [items, conceptsOnly, actions, track],
  );
  // The palette shows labelled groups; the concept switcher is one plain list.
  const grouped = !startAtCurrent;
  const ordered = useMemo<{ entry: SearchEntry; group: Group | null }[]>(
    () => (grouped ? groupedResults(query, entries, currentId) : search(query, entries).map((entry) => ({ entry, group: null }))),
    [grouped, query, entries, currentId],
  );
  const results = useMemo(() => ordered.map((o) => o.entry), [ordered]);
  const currentIndex = startAtCurrent && query === "" && currentId ? results.findIndex((r) => r.id === currentId) : -1;
  const [active, setActive] = useState(Math.max(currentIndex, 0));
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  useConceptPrefetch(query.trim().length >= 3 ? results[activeIndex]?.href ?? null : null);

  useEffect(() => {
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, results]);

  // While the chosen page loads, its row shows a spinner and the list stays open; it closes once the page is in.
  const [navigating, startNavigation] = useTransition();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const sawNavigation = useRef(false);
  useEffect(() => {
    if (navigating) sawNavigation.current = true;
    else if (pendingHref !== null && sawNavigation.current) {
      sawNavigation.current = false;
      setPendingHref(null);
      onNavigate();
    }
  }, [navigating, pendingHref, onNavigate]);

  const choose = (entry: SearchEntry) => {
    if (entry.href === null) {
      onNavigate();
      onAction?.(entry.id);
      return;
    }
    const href = entry.href;
    setPendingHref(href);
    startNavigation(() => router.push(href));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((activeIndex + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((activeIndex - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(results[activeIndex]);
    }
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b px-3">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length > 0 ? `${listId}-${activeIndex}` : undefined}
          aria-label={placeholder.replace("…", "")}
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className={cn("overflow-y-auto p-1", listClassName)}>
        {results.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">No matches</li>}
        {results.map((r, i) => {
          const isCurrent = r.id === currentId;
          const group = ordered[i].group;
          const label = group !== null && (i === 0 || group !== ordered[i - 1].group) ? GROUP_LABELS[group] : null;
          return (
            <Fragment key={r.id}>
              {label && (
                <li role="presentation" className={cn("px-2 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase", i > 0 && "mt-1 border-t")}>
                  {label}
                </li>
              )}
            <li
              id={`${listId}-${i}`}
              ref={(el) => {
                optionRefs.current[i] = el;
              }}
              role="option"
              aria-selected={i === activeIndex}
              onMouseMove={() => i !== activeIndex && setActive(i)}
            >
              {r.href === null ? (
                <ActionRow entry={r} active={i === activeIndex} onChoose={() => choose(r)} />
              ) : (
                <Link
                  prefetch={false}
                  href={r.href}
                  tabIndex={-1}
                  onClick={(e) => {
                    // Let modified clicks open a new tab as usual.
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    choose(r);
                  }}
                  aria-current={isCurrent ? "page" : undefined}
                  aria-busy={pendingHref === r.href || undefined}
                  className={cn(row, i === activeIndex && "bg-accent text-accent-foreground")}
                >
                  {pendingHref === r.href ? (
                    <LoaderCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
                  ) : (
                    <CheckIcon aria-hidden className={cn("mt-0.5 size-4 shrink-0", isCurrent ? "text-flow-primary" : "invisible")} />
                  )}
                  <span className="min-w-0">
                    <span className={cn("block", isCurrent && "font-medium")}>{r.title}</span>
                    <span className="block text-xs text-muted-foreground">{r.subtitle}</span>
                  </span>
                </Link>
              )}
            </li>
            </Fragment>
          );
        })}
      </ul>
      <p aria-live="polite" className="sr-only">
        {pendingHref === null ? "" : "Opening page…"}
      </p>
    </div>
  );
}

/** An action row: its icon, its label, and a check when it is the active choice (the current theme). */
function ActionRow({ entry, active, onChoose }: { entry: SearchEntry; active: boolean; onChoose: () => void }) {
  const Icon = ACTION_ICONS[entry.id] ?? SettingsIcon;
  return (
    <button type="button" tabIndex={-1} onClick={onChoose} className={cn(row, active && "bg-accent text-accent-foreground")}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className={cn("block", entry.checked && "font-medium")}>{entry.title}</span>
        <span className="block text-xs text-muted-foreground">{entry.subtitle}</span>
      </span>
      {entry.checked && (
        <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-flow-primary">
          <CheckIcon aria-hidden className="size-4" />
          current
        </span>
      )}
    </button>
  );
}
