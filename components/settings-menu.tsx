"use client";

import { useEffect, useId, useState } from "react";
import { SettingsIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSwitchItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useResumeSetting } from "@/hooks/use-resume-setting";

/** Dispatched on window (by the ⌘K palette) to open this menu. */
export const OPEN_SETTINGS_EVENT = "sdv:open-settings";

/** Header gear menu with the site's settings; for now, whether simulations resume when the reader comes back. */
export function SettingsMenu() {
  const [resume, setResume] = useResumeSetting();
  const [open, setOpen] = useState(false);
  const hintId = useId();

  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, openMenu);
  }, []);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Settings">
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
