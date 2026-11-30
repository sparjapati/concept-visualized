import { describe, expect, it } from "vitest";
import {
  RING_SIZE,
  addServer,
  assignKeys,
  clockwiseNodes,
  createRing,
  hash,
  modNOwner,
  movedKeys,
  ownerNodeOf,
  ownerOf,
  preferenceList,
  preferenceWalk,
  removeServer,
  setVnodesPerServer,
} from "@/lib/sim/hash-ring";

const keys = Array.from({ length: 2000 }, (_, i) => `key-${i}`);

function countByOwner(assignment: Record<string, string | null>) {
  const counts: Record<string, number> = {};
  for (const owner of Object.values(assignment)) {
    if (owner) counts[owner] = (counts[owner] ?? 0) + 1;
  }
  return counts;
}

describe("hash", () => {
  it("is deterministic and within [0, RING_SIZE)", () => {
    for (let i = 0; i < 1000; i++) {
      const input = `input-${i}`;
      const h = hash(input);
      expect(h).toBe(hash(input));
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(RING_SIZE);
    }
  });
});

describe("createRing", () => {
  it("creates vnodesPerServer nodes per server, sorted by position", () => {
    const ring = createRing(["s1", "s2", "s3"], 4);
    expect(ring.nodes).toHaveLength(12);
    for (let i = 1; i < ring.nodes.length; i++) {
      expect(ring.nodes[i].position).toBeGreaterThanOrEqual(ring.nodes[i - 1].position);
    }
  });
});

describe("ownerNodeOf", () => {
  it("returns the first vnode clockwise from the key, consistent with ownerOf", () => {
    const ring = createRing(["s1", "s2", "s3"], 8);
    for (const key of keys.slice(0, 200)) {
      const node = ownerNodeOf(ring, key)!;
      expect(node.server).toBe(ownerOf(ring, key));
      const target = hash(key);
      const clockwise = ring.nodes.filter((n) => n.position >= target);
      expect(node).toBe(clockwise.length > 0 ? clockwise[0] : ring.nodes[0]);
    }
  });

  it("returns null on an empty ring", () => {
    expect(ownerNodeOf(createRing([], 3), "k")).toBeNull();
  });
});

describe("ownerOf", () => {
  it("wraps around to the first node when the key hash exceeds every position", () => {
    const ring = createRing(["s1", "s2", "s3"], 4);
    const last = ring.nodes[ring.nodes.length - 1].position;
    const key = Array.from({ length: 10000 }, (_, i) => `k${i}`).find((k) => hash(k) > last);
    expect(key).toBeDefined();
    expect(ownerOf(ring, key!)).toBe(ring.nodes[0].server);
  });

  it("returns null on an empty ring", () => {
    expect(ownerOf(createRing([], 3), "x")).toBeNull();
  });
});

describe.each([1, 50])("rebalancing with %i vnodes per server", (vnodes) => {
  const ring = createRing(["s1", "s2", "s3"], vnodes);
  const before = assignKeys(ring, keys);

  it("adding s4 moves keys only to s4", () => {
    const after = assignKeys(addServer(ring, "s4"), keys);
    const moved = movedKeys(before, after);
    expect(moved.length).toBeGreaterThan(0);
    for (const k of moved) expect(after[k]).toBe("s4");
  });

  it("removing s2 moves only keys s2 owned, and s2 owns nothing afterwards", () => {
    const after = assignKeys(removeServer(ring, "s2"), keys);
    for (const k of movedKeys(before, after)) expect(before[k]).toBe("s2");
    expect(Object.values(after)).not.toContain("s2");
  });
});

describe("balance", () => {
  it("is better with 100 vnodes than with 1 vnode", () => {
    const servers = ["s1", "s2", "s3", "s4"];
    const spread = (vnodes: number) => {
      const counts = Object.values(countByOwner(assignKeys(createRing(servers, vnodes), keys)));
      const min = counts.length < servers.length ? 1 : Math.min(...counts);
      return Math.max(...counts) / min;
    };
    expect(spread(100)).toBeLessThan(spread(1));
  });
});

describe("membership changes", () => {
  it("removing the only server yields an empty ring", () => {
    const ring = removeServer(createRing(["s1"], 3), "s1");
    expect(ring.servers).toEqual([]);
    expect(ring.nodes).toEqual([]);
  });

  it("adding an existing server or removing an absent one is a no-op", () => {
    const ring = createRing(["s1", "s2"], 3);
    expect(addServer(ring, "s1")).toEqual(ring);
    expect(removeServer(ring, "nope")).toEqual(ring);
  });
});

describe("setVnodesPerServer", () => {
  it("rebuilds the ring with the new vnode count", () => {
    const ring = setVnodesPerServer(createRing(["s1", "s2"], 2), 5);
    expect(ring.vnodesPerServer).toBe(5);
    expect(ring.nodes).toHaveLength(10);
  });

  it("throws RangeError for n < 1", () => {
    expect(() => setVnodesPerServer(createRing(["s1"], 2), 0)).toThrow(RangeError);
  });
});

describe("modNOwner", () => {
  it("is hash(key) mod n", () => {
    for (const key of keys.slice(0, 100)) {
      expect(modNOwner(key, 4)).toBe(hash(key) % 4);
      expect(modNOwner(key, 5)).toBeLessThan(5);
    }
  });

  it("moves about 4 in 5 keys going from 4 to 5 buckets", () => {
    const moved = keys.filter((k) => modNOwner(k, 4) !== modNOwner(k, 5)).length;
    expect(moved / keys.length).toBeGreaterThan(0.7);
    expect(moved / keys.length).toBeLessThan(0.9);
  });

  it("throws RangeError for n < 1", () => {
    expect(() => modNOwner("k", 0)).toThrow(RangeError);
  });
});

describe("preferenceWalk", () => {
  const ring = createRing(["s1", "s2", "s3"], 4);

  it("starts at the owner and walks clockwise, wrapping, skipping vnodes of servers already chosen", () => {
    for (const key of keys.slice(0, 200)) {
      const { visited, replicas } = preferenceWalk(ring, key, 3);
      expect(visited[0]).toBe(ownerNodeOf(ring, key));
      const start = ring.nodes.indexOf(visited[0]);
      visited.forEach((node, i) => expect(node).toBe(ring.nodes[(start + i) % ring.nodes.length]));
      expect(replicas).toEqual([...new Set(visited.map((n) => n.server))]);
      expect(replicas).toHaveLength(3);
      expect(visited[visited.length - 1].server).toBe(replicas[2]);
    }
  });

  it("caps replicas at the number of servers and stops after one lap", () => {
    const { visited, replicas } = preferenceWalk(ring, "k", 5);
    expect(replicas).toHaveLength(3);
    expect(visited.length).toBeLessThanOrEqual(ring.nodes.length);
  });

  it("is empty on an empty ring or for replicas < 1", () => {
    expect(preferenceWalk(createRing([], 4), "k", 3)).toEqual({ visited: [], replicas: [] });
    expect(preferenceWalk(ring, "k", 0)).toEqual({ visited: [], replicas: [] });
  });

  it("preferenceList returns just the replicas", () => {
    expect(preferenceList(ring, "user:8471", 2)).toEqual(preferenceWalk(ring, "user:8471", 2).replicas);
  });
});

describe("clockwiseNodes", () => {
  it("returns the first count vnodes clockwise from the key, without dedupe", () => {
    const ring = createRing(["s1", "s2"], 4);
    const nodes = clockwiseNodes(ring, "k", 3);
    const start = ring.nodes.indexOf(ownerNodeOf(ring, "k")!);
    expect(nodes).toEqual([0, 1, 2].map((i) => ring.nodes[(start + i) % ring.nodes.length]));
    expect(clockwiseNodes(ring, "k", 100)).toHaveLength(ring.nodes.length);
    expect(clockwiseNodes(createRing([], 1), "k", 3)).toEqual([]);
  });
});
