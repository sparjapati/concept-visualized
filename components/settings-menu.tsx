"use client";

import { useEffect, useId, useState } from "react";
import { SettingsIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSwitchItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useResumeSetting } from "@/hooks/use-resume-setting";
import { useSimSpeed } from "@/hooks/use-sim-speed";
import { SPEEDS, speedLabel, type Speed } from "@/lib/sim-speed";
import { cn } from "@/lib/utils";

/** Dispatched on window (by the ⌘K palette) to open this menu. */
export const OPEN_SETTINGS_EVENT = "sdv:open-settings";

/** Header gear menu with the site's settings: simulation speed, and whether simulations resume when the reader comes back. */
export function SettingsMenu() {
  const [resume, setResume] = useResumeSetting();
  const [speed, setSpeed] = useSimSpeed();
  const [open, setOpen] = useState(false);
  const hintId = useId();

  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, openMenu);
  }, []);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "max-sm:size-10")} aria-label="Settings">
        <SettingsIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Simulations</DropdownMenuLabel>
          <DropdownMenuSwitchItem checked={resume} onCheckedChange={setResume} aria-describedby={hintId}>
            Resume simulations when I come back
          </DropdownMenuSwitchItem>
          <p id={hintId} className="px-1.5 pt-0.5 pb-1.5 text-xs text-muted-foreground">
            {resume
              ? "A simulation paused when you switched tab or app starts again on your return."
              : "Switching tab or app stops a running simulation; press Play to start it again."}
          </p>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Simulation speed</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={String(speed)} onValueChange={(v) => setSpeed(Number(v) as Speed)}>
            {SPEEDS.map((s) => (
              <DropdownMenuRadioItem key={s} value={String(s)} closeOnClick={false}>
                {speedLabel(s)}
                {s === 1 && <span className="ml-auto text-xs text-muted-foreground">normal</span>}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <p className="px-1.5 pt-0.5 pb-1.5 text-xs text-muted-foreground">
            Applies to every simulation’s Play and live animation, on every page.
          </p>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
