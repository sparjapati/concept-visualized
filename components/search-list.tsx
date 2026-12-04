"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { CheckIcon, SearchIcon } from "lucide-react";
import { search } from "@/lib/search";
import { cn } from "@/lib/utils";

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
}: {
  inputRef?: Ref<HTMLInputElement>;
  onNavigate: () => void;
  currentId?: string;
  placeholder?: string;
  listClassName?: string;
  /** Leave out Home and the Roadmap. */
  conceptsOnly?: boolean;
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const results = useMemo(() => search(query).filter((r) => !conceptsOnly || r.kind === "concept"), [query, conceptsOnly]);
  const currentIndex = query === "" && currentId ? results.findIndex((r) => r.id === currentId) : -1;
  const [active, setActive] = useState(Math.max(currentIndex, 0));
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, results]);

  const open = (href: string) => {
    onNavigate();
    router.push(href);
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
      open(results[activeIndex].href);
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
        {results.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">No matching page</li>}
        {results.map((r, i) => {
          const isCurrent = r.id === currentId;
          return (
            <li
              key={r.id}
              id={`${listId}-${i}`}
              ref={(el) => {
                optionRefs.current[i] = el;
              }}
              role="option"
              aria-selected={i === activeIndex}
              onMouseMove={() => i !== activeIndex && setActive(i)}
            >
              <Link
                href={r.href}
                tabIndex={-1}
                onClick={onNavigate}
                aria-current={isCurrent ? "page" : undefined}
                className={cn("flex items-start gap-2 rounded-md px-2 py-1.5 text-sm outline-none", i === activeIndex && "bg-accent text-accent-foreground")}
              >
                <CheckIcon aria-hidden className={cn("mt-0.5 size-4 shrink-0", isCurrent ? "text-flow-primary" : "invisible")} />
                <span className="min-w-0">
                  <span className={cn("block", isCurrent && "font-medium")}>{r.title}</span>
                  <span className="block text-xs text-muted-foreground">{r.subtitle}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
