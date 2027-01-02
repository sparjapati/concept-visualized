"use client";

import Link, { useLinkStatus } from "next/link";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";
import { canPrefetchConcept } from "@/hooks/use-concept-prefetch";
import { createPortal } from "react-dom";

// Follow the router's actual transition, including cancellations and rapid clicks.
// A portal keeps the indicator visible outside clipped cards and sticky headers.
function NavigationStatus() {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return createPortal(
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-3 z-[100] mx-auto flex w-fit items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg"
    >
      <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
      Loading…
    </div>,
    document.body,
  );
}

export default function NavigationLink({ children, ...props }: ComponentProps<typeof Link>) {
  const router = useRouter();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), [props.href]);

  // Large directories disable viewport prefetching. Warm only the link under consideration.
  function warm() {
    const { href } = props;
    if (props.prefetch !== false || typeof href !== "string" || !canPrefetchConcept(href)) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => router.prefetch(href), 80);
  }

  return (
    <Link
      {...props}
      data-concept-card={props.prefetch === false && typeof props.href === "string" && props.href.startsWith("/concepts/") ? "" : undefined}
      onMouseEnter={event => { props.onMouseEnter?.(event); warm(); }}
      onMouseLeave={event => { props.onMouseLeave?.(event); window.clearTimeout(timer.current); }}
      onFocus={event => { props.onFocus?.(event); if (event.currentTarget.matches(":focus-visible")) warm(); }}
      onBlur={event => { props.onBlur?.(event); window.clearTimeout(timer.current); }}
      onClick={event => { window.clearTimeout(timer.current); props.onClick?.(event); }}
    >
      {children}
      <NavigationStatus />
    </Link>
  );
}
