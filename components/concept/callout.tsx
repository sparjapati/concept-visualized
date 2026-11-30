import { cn } from "@/lib/utils";

const TONES = {
  primary: "border-l-flow-primary bg-flow-primary/5",
  side: "border-l-flow-side bg-flow-side/5",
  success: "border-l-flow-success bg-flow-success/5",
  failure: "border-l-flow-failure bg-flow-failure/5",
} as const;

/** A highlighted paragraph: a rule worth remembering (primary) or an aside / misconception (side). */
export function Callout({
  tone = "primary",
  emphasis = false,
  children,
}: {
  tone?: keyof typeof TONES;
  /** Larger, medium-weight text for a one-sentence rule. */
  emphasis?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border-l-4 py-3 pr-4 pl-4",
        TONES[tone],
        emphasis ? "font-medium" : "text-sm leading-6",
      )}
    >
      {children}
    </div>
  );
}
