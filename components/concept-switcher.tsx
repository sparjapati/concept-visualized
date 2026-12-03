"use client";

import Link from "next/link";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";
import { cn } from "@/lib/utils";

/** Header menu for jumping between published concept pages; `currentSlug` is the page being viewed. */
export function ConceptSwitcher({ currentSlug }: { currentSlug: string }) {
  const published = CONCEPTS.filter((c) => PUBLISHED.has(c.slug));
  const current = published.find((c) => c.slug === currentSlug);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(buttonVariants({ variant: "outline" }), "max-w-[60vw] min-w-0 shrink sm:max-w-xs")}>
        <span className="sr-only">Concept: </span>
        <span className="truncate">{current?.title ?? "Concepts"}</span>
        <ChevronsUpDownIcon aria-hidden className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64 max-w-[calc(100vw-2rem)]">
        {published.map((c) => {
          const isCurrent = c.slug === currentSlug;
          return (
            <DropdownMenuLinkItem
              key={c.slug}
              render={<Link href={`/concepts/${c.slug}/`} />}
              // Client-side routing keeps the header mounted, so the menu must close itself.
              closeOnClick
              aria-current={isCurrent ? "page" : undefined}
              className="items-start gap-2 py-1.5"
            >
              <CheckIcon aria-hidden className={cn("mt-0.5", isCurrent ? "text-flow-primary" : "invisible")} />
              <span className="min-w-0">
                <span className={cn("block", isCurrent && "font-medium")}>{c.title}</span>
                <span className="block text-xs text-muted-foreground">{c.area}</span>
              </span>
            </DropdownMenuLinkItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
