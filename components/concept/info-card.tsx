import type { LucideIcon } from "lucide-react";

/** A bordered card with a title (and optional icon) for one item in a grid of related points. */
export function InfoCard({ title, icon: Icon, children }: { title: string; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="h-full space-y-2 rounded-xl border p-4 text-sm leading-6">
      <p className="flex items-center gap-2 text-base font-medium">
        {Icon && <Icon aria-hidden className="size-4 shrink-0 text-flow-side" />}
        {title}
      </p>
      <div className="space-y-2 text-muted-foreground">{children}</div>
    </div>
  );
}

/** Lays InfoCards out one per row on phones and two per row from `sm`. */
export function InfoCardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}
