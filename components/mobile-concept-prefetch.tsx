"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { canPrefetchConcept } from "@/hooks/use-concept-prefetch";

const pageBudget = 6;

// Rank before removing already-warmed links so small scrolls don't fetch the next batch.
export function centralConcepts(cards: { path: string; top: number; bottom: number }[], height: number) {
  const distance = (card: typeof cards[number]) => Math.abs(card.top + card.bottom - height);
  const ranked = cards.filter(({ top, bottom }) => bottom > top && top >= 0 && bottom <= height)
    .sort((a, b) => distance(a) - distance(b));
  return [...new Set(ranked.map(card => card.path))].slice(0, 2);
}

export function MobileConceptPrefetch() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!/^\/(?:roadmap\/?|progress\/?)?$/.test(pathname) || !matchMedia("(pointer: coarse)").matches) return;
    const warmed = new Set<string>();
    let timer: number;
    function preload() {
      if (document.hidden || warmed.size >= pageBudget) return;
      const cards = Array.from(document.querySelectorAll<HTMLAnchorElement>("main a[data-concept-card]"), link => {
        const { top, bottom } = link.getBoundingClientRect();
        return { path: link.pathname, top, bottom };
      });
      for (const path of centralConcepts(cards, window.innerHeight)) {
        if (warmed.size >= pageBudget || warmed.has(path) || !canPrefetchConcept(path, true)) continue;
        warmed.add(path);
        router.prefetch(path);
      }
    }
    function schedule() {
      window.clearTimeout(timer);
      if (warmed.size < pageBudget) timer = window.setTimeout(preload, 140);
    }
    function onClick(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest("[data-show-all]")) schedule();
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("toggle", schedule, true);
    document.addEventListener("click", onClick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("toggle", schedule, true);
      document.removeEventListener("click", onClick);
    };
  }, [pathname, router]);

  return null;
}
