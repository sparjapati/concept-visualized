"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { SearchIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { SearchList } from "@/components/search-list";
import { OPEN_SETTINGS_EVENT } from "@/components/settings-menu";
import { useResumeSetting } from "@/hooks/use-resume-setting";
import { useSimSpeed } from "@/hooks/use-sim-speed";
import { SPEEDS } from "@/lib/sim-speed";
import { actionEntries, paletteTrackEntries, type ActionId, type Theme } from "@/lib/search";
import { cn } from "@/lib/utils";

/** Whether the platform uses ⌘ rather than Ctrl, decided after hydration so the server render matches. */
function useIsMac() {
  const [mac, setMac] = useState(false);
  useEffect(() => {
    // Reading the platform is only possible in the browser; the first render assumes Ctrl.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  }, []);
  return mac;
}

/** Site-wide search: a header button, and ⌘K / Ctrl+K from anywhere, opening a dialog that finds pages and runs actions. */
export function CommandPalette({ currentId }: { currentId?: string }) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const mac = useIsMac();
  const { theme, setTheme } = useTheme();
  const [resume, setResume] = useResumeSetting();
  const [speed, setSpeed] = useSimSpeed();
  // The tracks ride along with the actions: both are extra entries on top of the site's pages.
  const actions = useMemo(
    () => [...actionEntries({ theme: theme as Theme | undefined, resume, speed }), ...paletteTrackEntries()],
    [theme, resume, speed],
  );

  const runAction = (id: string) => {
    const pickedSpeed = SPEEDS.find((s) => id === `speed-${s}`);
    if (pickedSpeed !== undefined) return setSpeed(pickedSpeed);
    switch (id as ActionId) {
      case "theme-light":
        return setTheme("light");
      case "theme-dark":
        return setTheme("dark");
      case "theme-system":
        return setTheme("system");
      case "resume-toggle":
        return setResume(!resume);
      case "open-settings":
        // After the dialog has closed and handed focus back, so the menu can take it.
        return window.setTimeout(() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT)), 0);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label="Search"
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm max-sm:size-10 max-sm:p-0 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        )}
      >
        <SearchIcon aria-hidden className="size-4" />
        <kbd className="hidden rounded border px-1 font-mono text-[10px] leading-4 sm:inline">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 duration-100 dark:bg-black/70 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <Dialog.Popup
          initialFocus={inputRef}
          className="fixed top-[12vh] left-1/2 z-50 flex max-h-[70vh] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <Dialog.Title className="sr-only">Search the site</Dialog.Title>
          {/* Remounted on every open, so each search starts empty. */}
          {open && (
            <SearchList
              inputRef={inputRef}
              currentId={currentId}
              placeholder="Search pages, tracks and settings…"
              actions={actions}
              onAction={runAction}
              startAtCurrent={false}
              onNavigate={() => setOpen(false)}
              listClassName="max-h-[calc(70vh-2.5rem)]"
            />
          )}
          <p className="hidden border-t px-3 py-1.5 text-[11px] text-muted-foreground sm:block">
            <kbd className="font-mono">↑ ↓</kbd> to move · <kbd className="font-mono">Enter</kbd> to open · <kbd className="font-mono">Esc</kbd> to close
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
