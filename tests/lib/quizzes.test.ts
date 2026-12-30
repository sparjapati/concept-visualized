import { expect, it } from "vitest";
import { PUBLISHED } from "@/lib/concepts";
import { quizzes } from "@/lib/quizzes";

it("provides three distinct questions and choices per published concept", () => {
  expect(new Set(Object.keys(quizzes))).toEqual(PUBLISHED);
  for (const [slug, pairs] of Object.entries(quizzes)) {
    expect(pairs, slug).toHaveLength(3);
    expect(new Set(pairs.map(([answer]) => answer.trim().toLowerCase())).size, slug).toBe(3);
    expect(new Set(pairs.map(([, prompt]) => prompt.trim())).size, slug).toBe(3);
    for (const [answer, prompt] of pairs) {
      expect(answer.trim(), slug).not.toBe("");
      expect(prompt, slug).toMatch(/.+\?$/);
    }
  }
});
