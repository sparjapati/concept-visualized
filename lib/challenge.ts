import { EVICTION_TRACE, simulateEviction, type EvictionPolicy } from "./sim/caching";
import { measuredFpRate, rebuild, sampleKey } from "./sim/bloom-filters";
import { tokenBucket } from "./sim/rate-limiters";
import { challenges } from "./paths";

function scenario(title: string, goal: string, hint: string, explanation: string,
  first: [string, string[]], second: [string, string[]],
  run: (a: string, b: number) => { result: string; pass: boolean }) {
  return { title, goal, hint, explanation, first, second,
    results: first[1].map(a => second[1].map(b => run(a, Number(b)))) };
}

export function challengeFor(slug: string) {
  switch (slug) {
    case "caching-fundamentals":
      return scenario(challenges[slug], "Each miss costs one database read. Keep reads at 7 or fewer with at most 3 slots. Start empty and replay " + EVICTION_TRACE.join(" → ") + ".",
        "Which policy remembers how often A was used, even after a scan?",
        "LFU protects frequently used A when E, F and G arrive once each.",
        ["Policy", ["FIFO","LRU","LFU"]], ["Slots", ["1","2","3"]], (policy, slots) => {
          const steps = simulateEviction(policy.toLowerCase() as EvictionPolicy, EVICTION_TRACE, slots);
          const hits = steps.filter(s => s.hit).length;
          return { result: `${steps.length - hits} database reads · ${hits} hits`, pass: hits >= 3 };
        });
    case "bloom-filters":
      return scenario(challenges[slug], "Store 16 users in at most 128 bits. Get fewer than 20 false positives across 1,000 absent guest IDs.",
        "Give the filter more bits, then try a hash count near (bits ÷ users) × 0.69.",
        "Extra hashes help until too many bits are set. The best count depends on the sample.",
        ["Bits", ["64","96","128"]], ["Hashes", ["1","2","3","4","5","6"]], (bits, k) => {
          const filter = rebuild(Array.from({ length: 16 }, (_, i) => sampleKey(i)), Number(bits), k);
          const { fp } = measuredFpRate(filter);
          return { result: `${fp} false positives out of 1,000`, pass: fp < 20 };
        });
    case "rate-limiters":
      return scenario(challenges[slug], "A full token bucket gets 10 requests at once, then 10 more one second later. Admit exactly 6 in the first burst and 3 in the second.",
        "The first burst empties the bucket. How many tokens return in one second?",
        "Capacity limits the initial burst. Refill controls how quickly the next burst can pass.",
        ["Capacity", ["4","5","6","7","8"]], ["Tokens per second", ["1","2","3","4","5"]], (size, refillPerSec) => {
          const bucket = tokenBucket({ capacity: Number(size), refillPerSec });
          let state = bucket.initial(0);
          const [a,b] = [0,1000].map(time => {
            let allowed = 0;
            for (let i = 0; i < 10; i++) {
              const decision = bucket.tryAcquire(state, time);
              state = decision.state;
              if (decision.allowed) allowed++;
            }
            return allowed;
          });
          return { result: `Admitted ${a} first, then ${b} after one second`, pass: a === 6 && b === 3 };
        });
    default: return null;
  }
}
