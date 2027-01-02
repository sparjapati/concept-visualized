"use client";

import Link from "@/components/navigation-link";
import { Bookmark, ChartNoAxesColumn } from "lucide-react";
import { useBookmarks } from "@/hooks/use-completed-concepts";
import { bookmarks } from "@/lib/completed-concepts";
import { indexedConcept } from "@/lib/site-index";
import { cn } from "@/lib/utils";

export function BookmarkButton({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const saved = useBookmarks().has(slug);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Bookmark ${indexedConcept(slug)?.title}`}
      title={saved ? "Remove bookmark" : "Bookmark"}
      onClick={() => saved ? bookmarks.remove(slug) : bookmarks.add(slug)}
      className={cn("inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
        compact ? "w-11" : "border px-3", saved && "text-flow-primary")}
    >
      <Bookmark aria-hidden className={cn("size-4", saved && "fill-current")} />
      {!compact && (saved ? "Bookmarked" : "Bookmark")}
    </button>
  );
}

export function ProgressLink() {
  return (
    <Link href="/progress/" prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      <ChartNoAxesColumn aria-hidden className="size-5 text-flow-primary" />
      My progress &amp; bookmarks
    </Link>
  );
}
