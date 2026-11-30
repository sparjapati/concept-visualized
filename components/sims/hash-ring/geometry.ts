import { RING_SIZE } from "@/lib/sim/hash-ring";
import { entityColourOf } from "@/components/viz/palette";
import { arcPath as polarArcPath, fractionToAngle, polarPoint } from "@/components/viz/polar";
import { SERVER_NAMES } from "./state";

/** Ring visuals share a 400×400 viewBox centred on (200, 200). */
export const VIEW = 400;
export const CENTRE = VIEW / 2;

/** A server's identity colour (`--entity-n`), muted for no owner. */
export function colourOf(server: string | null | undefined): string {
  return entityColourOf(SERVER_NAMES, server);
}

/** Ring position → angle, 0 at 12 o'clock, increasing clockwise. */
export function angleOf(position: number): number {
  return fractionToAngle(position / RING_SIZE);
}

export function point(radius: number, angle: number): [number, number] {
  return polarPoint(CENTRE, CENTRE, radius, angle);
}

export function arcPath(radius: number, from: number, to: number): string {
  return polarArcPath(CENTRE, CENTRE, radius, from, to);
}
