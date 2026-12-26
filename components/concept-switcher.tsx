"use client";

import { useRef, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { ChevronsUpDownIcon } from "lucide-react";
import { SearchList } from "@/components/search-list";
import { buttonVariants } from "@/components/ui/button";
import { indexedConcept, indexedTrackTitle } from "@/lib/site-index";
import { cn } from "@/lib/utils";

/** Header control for jumping between the current track's concept pages: a searchable list; `currentSlug` is the page being viewed. */
export function ConceptSwitcher({ currentSlug }: { currentSlug: string }) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const current = indexedConcept(currentSlug);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={cn(buttonVariants({ variant: "outline" }), "max-w-[60vw] min-w-0 shrink max-sm:h-10 sm:max-w-xs")}>
        <span className="sr-only">Concept: </span>
        <span className="truncate">{current?.title ?? "Concepts"}</span>
        <ChevronsUpDownIcon aria-hidden className="text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="isolate z-50 outline-none">
          <Popover.Popup
            initialFocus={inputRef}
            aria-label="Switch concept"
            className="w-72 max-w-[calc(100vw-2rem)] origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            {/* Remounted on every open, so the query starts empty with the current page highlighted. */}
            {open && (
              <SearchList
                inputRef={inputRef}
                currentId={currentSlug}
                conceptsOnly
                track={current?.track}
                placeholder={current ? `Search ${indexedTrackTitle(current.track)} concepts…` : undefined}
                onNavigate={() => setOpen(false)}
                listClassName="max-h-[min(24rem,calc(var(--available-height)-2.5rem))]"
              />
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
