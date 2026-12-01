import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  neutral: "border-border bg-card",
  primary: "border-flow-primary/40 bg-flow-primary/10",
  side: "border-flow-side/50 bg-flow-side/10",
  success: "border-flow-success/40 bg-flow-success/10",
  failure: "border-flow-failure/40 bg-flow-failure/10",
} as const;

const ICON_TONES = {
  neutral: "text-muted-foreground",
  primary: "text-flow-primary",
  side: "text-flow-side",
  success: "text-flow-success",
  failure: "text-flow-failure",
} as const;

export type FlowStep = {
  label: string;
  /** Small print under the label, e.g. what this hop does. */
  detail?: string;
  icon?: LucideIcon;
  tone?: keyof typeof TONES;
};

/**
 * A left-to-right chain of boxes joined by arrows, e.g. the hops a request takes. Wraps onto
 * further lines on narrow screens; `label` names the whole chain for screen readers.
 */
export function FlowChain({ steps, label, className }: { steps: FlowStep[]; label: string; className?: string }) {
  return (
    <ol aria-label={label} className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-2", className)}>
      {steps.map((step, i) => {
        const tone = step.tone ?? "neutral";
        const Icon = step.icon;
        return (
          <li key={`${step.label}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            <span className={cn("flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm", TONES[tone])}>
              {Icon && <Icon aria-hidden className={cn("size-4 shrink-0", ICON_TONES[tone])} />}
              <span>
                <span className="block font-medium leading-5">{step.label}</span>
                {step.detail && <span className="block text-xs leading-4 text-muted-foreground">{step.detail}</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
