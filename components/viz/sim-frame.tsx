import type { Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * The card every interactive visual sits in: a mono label and optional meta line on top, the
 * visual, then an optional controls area separated by a rule, then an optional footnote.
 */
export function SimFrame({
  label,
  meta,
  controls,
  footnote,
  ref,
  className,
  children,
}: {
  label: string;
  meta?: React.ReactNode;
  controls?: React.ReactNode;
  footnote?: React.ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={cn("scroll-mt-20 rounded-2xl border bg-card p-4 shadow-sm sm:p-5", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">{label}</p>
        {meta && <div className="font-mono text-xs text-muted-foreground">{meta}</div>}
      </div>
      {children}
      {controls && <div className="mt-4 space-y-4 border-t pt-4">{controls}</div>}
      {/* A div, so a footnote may hold a legend list as well as text. */}
      {footnote && <div className="mt-3 text-xs text-muted-foreground text-pretty">{footnote}</div>}
    </div>
  );
}
