import { NOTES_BASE_URL } from "@/lib/site";

export type ConceptArea =
  | "Scaling & Partitioning"
  | "Traffic Control"
  | "Distributed Transactions"
  | "Distributed Data";

export type Concept = {
  slug: string;
  title: string;
  tagline: string;
  area: ConceptArea;
  noteFile: string;
  related: string[];
};

export const CONCEPTS: Concept[] = [
  {
    slug: "consistent-hashing",
    title: "Consistent Hashing",
    tagline: "Add or remove a node and only a small slice of keys moves.",
    area: "Scaling & Partitioning",
    noteFile: "consistent-hashing.md",
    related: [],
  },
  {
    slug: "rate-limiters",
    title: "Rate Limiters",
    tagline: "Cap how fast clients can call you, and see what each algorithm lets through.",
    area: "Traffic Control",
    noteFile: "rate-limiters.md",
    related: [],
  },
  {
    slug: "saga-pattern",
    title: "Saga Pattern",
    tagline: "A distributed transaction as local steps with compensations on failure.",
    area: "Distributed Transactions",
    noteFile: "saga-pattern-compensating-transactions.md",
    related: [],
  },
  {
    slug: "cap-theorem",
    title: "CAP Theorem",
    tagline: "During a network partition, choose consistency or availability.",
    area: "Distributed Data",
    noteFile: "cap-theorem.md",
    related: ["saga-pattern"],
  },
];

/** Slugs whose interactive page is live; each page task adds its slug. */
export const PUBLISHED: Set<string> = new Set(["consistent-hashing"]);

export function getConcept(slug: string): Concept {
  const concept = CONCEPTS.find((c) => c.slug === slug);
  if (!concept) throw new Error(`unknown concept slug: ${slug}`);
  return concept;
}

export function noteUrl(c: Concept): string {
  return NOTES_BASE_URL + c.noteFile;
}
