"use client";

import { useId } from "react";
import { ChevronDownIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** Above this many options a row of buttons wraps into several lines, so the picker becomes a dropdown. */
export const MAX_BUTTON_OPTIONS = 6;

/**
 * A labelled single choice, e.g. a sim's mode or the fault to inject: a row of toggle buttons, or
 * a dropdown when there are more than `MAX_BUTTON_OPTIONS` choices, which keeps a main sim short
 * enough to fit beside the prose.
 */
export function OptionPicker<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  dropdown = options.length > MAX_BUTTON_OPTIONS,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Render as a dropdown; defaults to true above `MAX_BUTTON_OPTIONS` choices. */
  dropdown?: boolean;
}) {
  const id = useId();
  if (dropdown) {
    return (
      <div className="space-y-1.5">
        <label className="block text-xs font-medium" htmlFor={id}>
          {label}
        </label>
        <div className="relative">
          <select
            id={id}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value as T)}
            className="h-8 w-full appearance-none rounded-lg border bg-background pr-8 pl-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium" id={id}>
        {label}
      </p>
      <ToggleGroup
        aria-labelledby={id}
        variant="outline"
        size="sm"
        className="flex-wrap"
        disabled={disabled}
        value={[value]}
        onValueChange={(picked) => {
          const v = picked[0] as T | undefined;
          if (v) onChange(v);
        }}
      >
        {options.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value}>
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
