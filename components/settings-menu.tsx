"use client";

import { useId } from "react";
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

/** Header gear menu with the site's settings; for now, whether simulations resume when the reader comes back. */
export function SettingsMenu() {
  const [resume, setResume] = useResumeSetting();
  const hintId = useId();
  return (
    <DropdownMenu>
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
