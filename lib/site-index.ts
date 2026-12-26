/**
 * The slim, client-safe view of the site's catalogue (see scripts/gen-site-index.mjs). Client components read
 * concepts and tracks from here rather than lib/concepts.ts, which carries far more text than they need.
 */
import type { Track } from "@/lib/concepts";
import { CONCEPT_INDEX, TRACK_INDEX, type IndexedConcept, type IndexedTrack } from "@/lib/site-index.generated";

export { CONCEPT_INDEX, TRACK_INDEX, type IndexedConcept, type IndexedTrack };

const BY_SLUG = new Map(CONCEPT_INDEX.map((c) => [c.slug, c]));

/** The published concept with this slug, or undefined. */
export const indexedConcept = (slug: string): IndexedConcept | undefined => BY_SLUG.get(slug);

export const indexedTrackTitle = (t: Track): string => TRACK_INDEX.find((x) => x.id === t)!.title;
