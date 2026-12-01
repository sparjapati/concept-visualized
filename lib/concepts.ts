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
  related: string[];
};

export const CONCEPTS: Concept[] = [
  {
    slug: "consistent-hashing",
    title: "Consistent Hashing",
    tagline: "Add or remove a node and only a small slice of keys moves.",
    area: "Scaling & Partitioning",
    related: [],
  },
  {
    slug: "rate-limiters",
    title: "Rate Limiters",
    tagline: "Cap how fast clients can call you, and see what each algorithm lets through.",
    area: "Traffic Control",
    related: [],
  },
  {
    slug: "saga-pattern",
    title: "Saga Pattern",
    tagline: "A distributed transaction as local steps with compensations on failure.",
    area: "Distributed Transactions",
    related: [],
  },
  {
    slug: "cap-theorem",
    title: "CAP Theorem",
    tagline: "During a network partition, choose consistency or availability.",
    area: "Distributed Data",
    related: ["saga-pattern"],
  },
];

/** Slugs whose interactive page is live; each page task adds its slug. */
export const PUBLISHED: Set<string> = new Set(["consistent-hashing", "rate-limiters", "saga-pattern", "cap-theorem"]);

export function getConcept(slug: string): Concept {
  const concept = CONCEPTS.find((c) => c.slug === slug);
  if (!concept) throw new Error(`unknown concept slug: ${slug}`);
  return concept;
}
