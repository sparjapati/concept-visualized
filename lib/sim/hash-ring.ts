export const RING_SIZE = 2 ** 32;

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * FNV-1a 32-bit hash of the string's UTF-8 bytes, followed by the murmur3 fmix32 finalizer,
 * as an unsigned integer in [0, RING_SIZE). The finalizer is there because plain FNV-1a
 * clusters sequential labels (`s1#0`, `s1#1`, ...), so extra vnodes would not improve balance.
 */
export function hash(input: string): number {
  let h = FNV_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(input)) {
    h ^= byte;
    h = Math.imul(h, FNV_PRIME);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export type VirtualNode = { server: string; replica: number; position: number };
export type HashRing = {
  servers: string[];
  vnodesPerServer: number;
  /** Sorted by position, ascending. */
  nodes: VirtualNode[];
};

export function createRing(servers: string[], vnodesPerServer: number): HashRing {
  const nodes = servers.flatMap((server) =>
    Array.from({ length: vnodesPerServer }, (_, replica) => ({
      server,
      replica,
      position: hash(`${server}#${replica}`),
    })),
  );
  nodes.sort((a, b) => a.position - b.position);
  return { servers: [...servers], vnodesPerServer, nodes };
}

export function addServer(ring: HashRing, server: string): HashRing {
  if (ring.servers.includes(server)) return ring;
  return createRing([...ring.servers, server], ring.vnodesPerServer);
}

export function removeServer(ring: HashRing, server: string): HashRing {
  if (!ring.servers.includes(server)) return ring;
  return createRing(
    ring.servers.filter((s) => s !== server),
    ring.vnodesPerServer,
  );
}

export function setVnodesPerServer(ring: HashRing, n: number): HashRing {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`vnodesPerServer must be an integer >= 1, got ${n}`);
  }
  return createRing(ring.servers, n);
}

/** The first vnode clockwise with position >= hash(key), wrapping past the end; null on an empty ring. */
export function ownerNodeOf(ring: HashRing, key: string): VirtualNode | null {
  const { nodes } = ring;
  if (nodes.length === 0) return null;
  const target = hash(key);
  let lo = 0;
  let hi = nodes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (nodes[mid].position < target) lo = mid + 1;
    else hi = mid;
  }
  return nodes[lo % nodes.length];
}

/** The server owning the first vnode clockwise from the key; null on an empty ring. */
export function ownerOf(ring: HashRing, key: string): string | null {
  return ownerNodeOf(ring, key)?.server ?? null;
}

export function assignKeys(ring: HashRing, keys: string[]): Record<string, string | null> {
  const assignment: Record<string, string | null> = {};
  for (const key of keys) assignment[key] = ownerOf(ring, key);
  return assignment;
}

export function movedKeys(
  before: Record<string, string | null>,
  after: Record<string, string | null>,
): string[] {
  return Object.keys(after).filter((key) => before[key] !== after[key]);
}

/** The naive router: bucket `hash(key) mod n`, in [0, n). */
export function modNOwner(key: string, n: number): number {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`n must be an integer >= 1, got ${n}`);
  }
  return hash(key) % n;
}

/** The first `count` vnodes clockwise from the key (owner first), at most one full lap, no dedupe. */
export function clockwiseNodes(ring: HashRing, key: string, count: number): VirtualNode[] {
  const owner = ownerNodeOf(ring, key);
  if (!owner) return [];
  const start = ring.nodes.indexOf(owner);
  const length = Math.min(Math.max(count, 0), ring.nodes.length);
  return Array.from({ length }, (_, i) => ring.nodes[(start + i) % ring.nodes.length]);
}

/**
 * Dynamo's preference list: walk clockwise from the key's owner and take the next `replicas`
 * distinct physical servers. `visited` is every vnode stepped on, including the ones skipped
 * because their server was already chosen.
 */
export function preferenceWalk(
  ring: HashRing,
  key: string,
  replicas: number,
): { visited: VirtualNode[]; replicas: string[] } {
  const visited: VirtualNode[] = [];
  const chosen: string[] = [];
  const wanted = Math.min(replicas, ring.servers.length);
  if (wanted < 1) return { visited, replicas: chosen };
  for (const node of clockwiseNodes(ring, key, ring.nodes.length)) {
    visited.push(node);
    if (!chosen.includes(node.server)) chosen.push(node.server);
    if (chosen.length === wanted) break;
  }
  return { visited, replicas: chosen };
}

export function preferenceList(ring: HashRing, key: string, replicas: number): string[] {
  return preferenceWalk(ring, key, replicas).replicas;
}
