"use client";

import { PRESETS, type PresetName } from "./state";
import { ShowMeClockSync } from "./store";

/** A prose "show me" button that loads one of the sim's named presets and plays the exchange. */
export function ShowPreset({ preset, children }: { preset: PresetName; children: React.ReactNode }) {
  return <ShowMeClockSync action={{ type: "setVariant", variant: PRESETS[preset], play: true }}>{children}</ShowMeClockSync>;
}
