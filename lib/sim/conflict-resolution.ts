/**
 * Two replicas took different writes for the same key during a partition; on reconnect someone
 * must pick what they converge on. Last-write-wins (by clock stamp), an application-level union
 * merge, or a CRDT counter that merges deterministically.
 */

export type Side = "A" | "B";

/** A write stamped by its replica's clock: real time plus that clock's skew. */
export type Stamped<T> = { value: T; realTimeMs: number; clockSkewMs: number };

const stamp = (w: Stamped<unknown>) => w.realTimeMs + w.clockSkewMs;

/** Keeps the write with the higher clock stamp (a tie goes to B); the other is discarded. */
export function lastWriteWins<T>(a: Stamped<T>, b: Stamped<T>): { winner: Side; value: T } {
  return stamp(a) > stamp(b) ? { winner: "A", value: a.value } : { winner: "B", value: b.value };
}

/** Every item from both sides, once each, in first-seen order. */
export function unionMerge(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])];
}

/** A grow-only counter CRDT: each replica counts its own increments. */
export type GCounter = Record<string, number>;

export function incrementCounter(c: GCounter, replica: string, by: number): GCounter {
  if (!Number.isInteger(by) || by < 0) throw new RangeError(`increment ${by} must be a non-negative integer`);
  return { ...c, [replica]: (c[replica] ?? 0) + by };
}

/** Per-replica max: the same answer whatever the order or how often it is applied. */
export function mergeCounters(a: GCounter, b: GCounter): GCounter {
  const out: GCounter = { ...a };
  for (const [replica, n] of Object.entries(b)) out[replica] = Math.max(out[replica] ?? 0, n);
  return out;
}

export function counterValue(c: GCounter): number {
  return Object.values(c).reduce((sum, n) => sum + n, 0);
}

export type ConflictData = "cart" | "likes";
export type ConflictStrategy = "lww" | "merge";

/** The fixed scenario: A writes at 1.0 s, B writes later at 2.0 s (real time); B's clock may be skewed. */
export const WRITE_A_MS = 1000;
export const WRITE_B_MS = 2000;
export const BASE_CART = ["mug"];
export const CART_ADD = { A: "book", B: "lamp" } as const;
export const BASE_LIKES: GCounter = { A: 5, B: 5 };
export const LIKES_ADD = { A: 3, B: 2 } as const;

export type ConflictOutcome = { result: string; winner: Side | null; lost: string[] };

export function resolveScenario(data: ConflictData, strategy: ConflictStrategy, skewBMs: number): ConflictOutcome {
  const at = (side: Side) => ({
    realTimeMs: side === "A" ? WRITE_A_MS : WRITE_B_MS,
    clockSkewMs: side === "A" ? 0 : skewBMs,
  });
  if (data === "cart") {
    const a = [...BASE_CART, CART_ADD.A];
    const b = [...BASE_CART, CART_ADD.B];
    if (strategy === "merge") return { result: unionMerge(a, b).join(", "), winner: null, lost: [] };
    const { winner, value } = lastWriteWins({ value: a, ...at("A") }, { value: b, ...at("B") });
    return { result: value.join(", "), winner, lost: [winner === "A" ? CART_ADD.B : CART_ADD.A] };
  }
  const a = incrementCounter(BASE_LIKES, "A", LIKES_ADD.A);
  const b = incrementCounter(BASE_LIKES, "B", LIKES_ADD.B);
  if (strategy === "merge") return { result: String(counterValue(mergeCounters(a, b))), winner: null, lost: [] };
  // Without a CRDT, each side stored a plain total; LWW keeps one total.
  const { winner, value } = lastWriteWins({ value: counterValue(a), ...at("A") }, { value: counterValue(b), ...at("B") });
  return { result: String(value), winner, lost: [`+${winner === "A" ? LIKES_ADD.B : LIKES_ADD.A} likes`] };
}
