type SliderValue = number | readonly number[];

/** The values a Slider renders thumbs for: a scalar means one thumb, an array one per entry. */
export function thumbValues(
  value: SliderValue | undefined,
  defaultValue: SliderValue | undefined,
  min: number,
  max: number,
): readonly number[] {
  const given = value ?? defaultValue;
  if (given === undefined) return [min, max];
  return typeof given === "number" ? [given] : given;
}

/** Reads the value of a single-thumb Slider's `onValueChange` / `onValueCommitted` callback. */
export function singleValue(value: SliderValue): number {
  return typeof value === "number" ? value : value[0];
}
