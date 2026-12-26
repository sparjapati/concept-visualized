// Milliseconds since an illustrative custom epoch. Keep the final value out of JS Number.
const initialTime = 100_000_000_000;
export function pack(ms: number, worker: number, seq: number) {
  for (const [value, bits] of [[ms, 41], [worker, 10], [seq, 12]]) {
    if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits) throw new RangeError("Field overflow");
  }
  return (BigInt(ms) * BigInt(2 ** 22) + BigInt(worker * 4096 + seq)).toString();
}

export type Scenario = "normal" | "shared" | "back" | "full";
type State = {
  ms: number;
  last: number;
  shared: boolean;
  seq: number;
  rows: { worker: number; seq: number; id: string | null; duplicate: boolean }[];
  blocked: "rollback" | "exhausted" | null;
};
export type Action = "issue" | "next" | "back" | "fill" | { preset: Scenario };

export function start(preset: Scenario = "normal"): State {
  const initial = advance({
    ms: initialTime, last: -1, shared: preset === "shared", seq: -1, rows: [], blocked: null,
  }, "issue");
  if (preset === "back") return advance(initial, "back");
  if (preset === "full") return advance(advance(initial, "fill"), "issue");
  return initial;
}

// The two processes always receive equal batches in lockstep, so their local counters match.
export function advance(s: State, action: Action): State {
  if (typeof action === "object") return start(action.preset);
  const ms = s.ms + (action === "back" ? -2 : action === "next" ? 1 : 0);
  const next = ms === s.last ? s.seq + 1 : 0;
  const blocked = ms < s.last ? "rollback" : next >= 4096 ? "exhausted" : null;
  const seq = blocked ? s.seq : action === "fill" ? 4095 : next;
  const rows = [7, s.shared ? 7 : 8].map(worker => ({
    worker, seq, id: blocked ? null : pack(ms, worker, seq), duplicate: false,
  }));
  rows[1].duplicate = rows[1].id !== null && rows[0].id === rows[1].id;
  return { ...s, ms, last: blocked ? s.last : ms, seq, rows, blocked };
}

export type Format = "v4" | "v7" | "ULID";
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// Input entropy is 16 bytes represented as hexadecimal. The UI supplies the randomness.
export function encode(kind: Format, time: number, entropy: string) {
  const prefix = time.toString(16).padStart(12, "0");
  if (kind === "ULID") {
    let n = BigInt("0x" + prefix + entropy.slice(12));
    let result = "";
    for (let i = 0; i < 26; i++) {
      result = alphabet[Number(n % BigInt(32))] + result;
      n /= BigInt(32);
    }
    return result;
  }
  const head = kind === "v4" ? entropy.slice(0, 12) : prefix;
  const variant = (8 | (parseInt(entropy[16], 16) & 3)).toString(16);
  return [head.slice(0, 8), head.slice(8), kind[1] + entropy.slice(13, 16),
    variant + entropy.slice(17, 20), entropy.slice(20)].join("-");
}

export function sample(kind: Format, entropy: string[], sameMs: boolean) {
  return entropy.map((hex, i) => ({
    order: i + 1, id: encode(kind, 1_750_000_000_000 + (sameMs ? 0 : i), hex),
  }));
}
