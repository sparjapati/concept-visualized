"use client";

import { useId } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** A labelled single-choice row of toggle buttons, e.g. a sim's mode or the fault to inject. */
export function OptionPicker<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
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
