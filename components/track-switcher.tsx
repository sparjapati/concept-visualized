"use client";

import { useMemo, useRef, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { ChevronsUpDownIcon } from "lucide-react";
import { SearchList } from "@/components/search-list";
import type { Track } from "@/lib/concepts";
import { trackEntries, trackEntryId } from "@/lib/search";
import { indexedTrackTitle } from "@/lib/site-index";
import { cn } from "@/lib/utils";

/** Header breadcrumb for the current track: a searchable list of tracks; picking one opens its first concept. */
export function TrackSwitcher({ current }: { current: Track }) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const items = useMemo(() => trackEntries(), []);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={cn(
          "flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-sm text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted data-popup-open:text-foreground",
        )}
      >
        <span className="sr-only">Track: </span>
        {indexedTrackTitle(current)}
        <ChevronsUpDownIcon aria-hidden className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="isolate z-50 outline-none">
          <Popover.Popup
            initialFocus={inputRef}
            aria-label="Switch track"
            className="w-64 max-w-[calc(100vw-2rem)] origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            {open && (
              <SearchList
                inputRef={inputRef}
                items={items}
                currentId={trackEntryId(current)}
                placeholder="Search tracks…"
                onNavigate={() => setOpen(false)}
              />
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
