import type { Change } from "@/lib/sim/java-hot-reload";

export type SourceLine = {
  text: string;
  kind: "same" | "changed" | "added";
  /** The breakpoint line the thread is paused on (in the original code). */
  paused?: boolean;
};

const s = (text: string, paused = false): SourceLine => ({ text, kind: "same", paused });
const c = (text: string, paused = false): SourceLine => ({ text, kind: "changed", paused });
const a = (text: string): SourceLine => ({ text, kind: "added" });

/** HitCounter as compiled when the JVM started. */
const ORIGINAL: SourceLine[] = [
  s("class HitCounter {"),
  s("  private val hits = HashMap<String, Int>()"),
  s(""),
  s("  fun record(path: String): Int {"),
  s("    val n = (hits[path] ?: 0) + 1", true),
  s("    hits[path] = n"),
  s("    return n"),
  s("  }"),
  s(""),
  s("  fun total() = hits.values.sum()"),
  s(""),
  s("  companion object { val LIMIT = 100 }"),
  s("}"),
];

const replace = (at: number, lines: SourceLine[], remove = 1) => [...ORIGINAL.slice(0, at), ...lines, ...ORIGINAL.slice(at + remove)];

/** The source after each edit, with the edited lines marked. */
export const EDITED: Record<Change, SourceLine[]> = {
  body: replace(4, [c("    val n = (hits[path] ?: 0) + 2", true)]),
  addMethod: replace(10, [s(""), a("  fun reset() = hits.clear()"), s("")]),
  addField: replace(1, [s("  private val hits = HashMap<String, Int>()"), a('  private val createdBy = "v2"')]),
  signature: replace(3, [c("  fun record(path: String, weight: Int): Int {"), c("    val n = (hits[path] ?: 0) + weight", true)], 2),
  initValue: replace(11, [c("  companion object { val LIMIT = 500 }")]),
  lambda: replace(4, [c("    val n = hits.merge(path, 1) { a, b -> a + b }!!", true)], 2),
};
