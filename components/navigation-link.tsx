"use client";

import Link, { useLinkStatus } from "next/link";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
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
  return (
    <Link {...props}>
      {children}
      <NavigationStatus />
    </Link>
  );
}
