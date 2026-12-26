export type Region = "US" | "EU";
export const addresses = { US: "192.0.2.10", EU: "198.51.100.20" };
type Cached = { ttl: number; answer: Region; expires: number; delegationExpires: number };
type State = {
  now: number;
  ttl: number;
  usDown: boolean;
  region: Region;
  cache: Partial<Record<Region, Cached>>;
  answer: Region;
  hops: string[];
};
type Action =
  | { type: "query"; after: number }
  | { type: "ttl"; ttl: number }
  | { type: "region"; region: Region }
  | { type: "toggle" }
  | { type: "preset"; name: "cold" | "warm" | "outage" | "recovered" };

export function destination(s: State): Region {
  return s.usDown ? "EU" : s.region;
}

function query(s: State): State {
  const old = s.cache[s.region];
  if (old && old.expires > s.now) return { ...s, answer: old.answer, hops: [] };

  // Model both referrals with a single lifetime, independent of the A record.
  const known = old && old.delegationExpires > s.now;
  const entry = {
    ttl: s.ttl, answer: destination(s),
    expires: s.now + s.ttl,
    delegationExpires: known ? old.delegationExpires : s.now + 600,
  };
  return {
    ...s, answer: entry.answer, cache: { ...s.cache, [s.region]: entry },
    hops: known ? ["example.com"] : ["Root", ".com", "example.com"],
  };
}

export function initialDns(): State {
  return query({ now: 0, ttl: 60, usDown: false, region: "US", cache: {}, answer: "US", hops: [] });
}

export function dnsReducer(s: State, action: Action): State {
  switch (action.type) {
    case "query": return query({ ...s, now: s.now + action.after });
    case "region": return query({ ...s, region: action.region });
    case "toggle": return query({ ...s, usDown: !s.usDown });
    case "ttl": return { ...s, ttl: action.ttl };
    case "preset": {
      const cold = initialDns();
      if (action.name === "cold") return cold;
      return query({ ...cold, now: action.name === "recovered" ? 60 : 10, usDown: action.name !== "warm" });
    }
  }
}

// One equally busy resolver per second of TTL, with evenly staggered refreshes.
// At detection each has between 1 and ttl seconds left on its old answer.
export function remainingOld(ttl: number, elapsed: number, detection: number) {
  return Math.round(100 * Math.max(0, 1 - Math.max(0, elapsed - detection) / ttl));
}
