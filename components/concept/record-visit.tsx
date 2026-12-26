"use client";

import { useEffect } from "react";
import { visitedConcepts } from "@/lib/visited-concepts";

/** Marks this concept page as visited for the roadmap's progress. Renders nothing. */
export function RecordVisit({ slug }: { slug: string }) {
  useEffect(() => visitedConcepts.add(slug), [slug]);
  return null;
}
