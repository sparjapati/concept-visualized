/**
 * HTTP versions: one page load (an HTML document, then the assets it references) over HTTP/1.0,
 * HTTP/1.1, HTTP/1.1 with domain sharding, HTTP/2 and HTTP/3, as a waterfall of connections.
 * Latency-bound on purpose: the link is never the bottleneck, so the differences come from
 * handshakes, how many requests a connection can carry at once, and what a lost packet stalls.
 * Pure: `loadPage(protocol, lossy)` returns the whole waterfall.
 */

export const PROTOCOLS = ["h1.0", "h1.1", "h1.1-sharded", "h2", "h3"] as const;
export type Protocol = (typeof PROTOCOLS)[number];

export const RTT_MS = 100;
/** TCP handshake (1 RTT) + TLS 1.3 (1 RTT). QUIC folds both into one. */
export const TCP_TLS_HANDSHAKE_MS = 2 * RTT_MS;
export const QUIC_HANDSHAKE_MS = RTT_MS;
/** Browsers open at most this many HTTP/1.x connections per origin. */
export const CONNECTIONS_PER_ORIGIN = 6;
/** How long a lost packet stalls whatever is waiting on it, until the retransmission arrives. */
export const LOSS_STALL_MS = 300;

export type AssetKind = "html" | "css" | "js" | "font" | "img" | "api";
export type Asset = { name: string; kind: AssetKind; serverMs: number; transferMs: number };

export const HTML: Asset = { name: "index.html", kind: "html", serverMs: 20, transferMs: 40 };

/** What index.html references, in document order. One API call is slow on the server. */
export const SUBRESOURCES: Asset[] = [
  { name: "app.css", kind: "css", serverMs: 5, transferMs: 40 },
  { name: "vendor.js", kind: "js", serverMs: 5, transferMs: 90 },
  { name: "app.js", kind: "js", serverMs: 5, transferMs: 70 },
  { name: "api/feed", kind: "api", serverMs: 300, transferMs: 20 },
  { name: "chart.js", kind: "js", serverMs: 5, transferMs: 50 },
  { name: "font.woff2", kind: "font", serverMs: 5, transferMs: 40 },
  { name: "hero.jpg", kind: "img", serverMs: 5, transferMs: 80 },
  { name: "logo.svg", kind: "img", serverMs: 5, transferMs: 15 },
  ...Array.from({ length: 8 }, (_, i): Asset => ({ name: `thumb-${i + 1}.jpg`, kind: "img", serverMs: 5, transferMs: 30 + ((i * 7) % 25) })),
];

/** The asset whose packet is lost in the lossy run, and when: partway through its transfer. */
export const LOST_ASSET = "vendor.js";

export type SegmentKind = "handshake" | "queued" | "request" | "stall";
export type Segment = { kind: SegmentKind; start: number; end: number; asset?: string; assetKind?: AssetKind };
export type ConnectionRow = { label: string; segments: Segment[] };

export type PageLoad = {
  rows: ConnectionRow[];
  /** When the last asset finished. */
  totalMs: number;
  connections: number;
  handshakes: number;
  /** Assets whose finish was pushed back by the lost packet. */
  stalled: string[];
};

/** One request on an open connection: a round trip to ask, server time, then the bytes. */
const requestMs = (a: Asset) => RTT_MS + a.serverMs + a.transferMs;

type Conn = { label: string; segments: Segment[]; freeAt: number; openAt: number; tcp: boolean };

function newConn(label: string, at: number, handshakeMs: number, tcp: boolean): Conn {
  return { label, segments: [{ kind: "handshake", start: at, end: at + handshakeMs }], freeAt: at + handshakeMs, openAt: at + handshakeMs, tcp };
}

function place(conn: Conn, a: Asset, discoveredAt: number) {
  const start = Math.max(conn.freeAt, discoveredAt);
  // Waiting behind another request; time spent while the connection was still handshaking shows as the handshake.
  const queuedFrom = Math.max(discoveredAt, conn.openAt);
  if (start > queuedFrom) conn.segments.push({ kind: "queued", start: queuedFrom, end: start, asset: a.name, assetKind: a.kind });
  const end = start + requestMs(a);
  conn.segments.push({ kind: "request", start, end, asset: a.name, assetKind: a.kind });
  conn.freeAt = end;
}

/** Applies one lost packet: everything it holds up, by protocol, finishes LOSS_STALL_MS later. */
function applyLoss(conns: Conn[], protocol: Protocol): string[] {
  const lostConn = conns.find((c) => c.segments.some((s) => s.kind === "request" && s.asset === LOST_ASSET));
  if (!lostConn) return [];
  const lostSeg = lostConn.segments.find((s) => s.kind === "request" && s.asset === LOST_ASSET)!;
  const asset = SUBRESOURCES.find((a) => a.name === LOST_ASSET)!;
  // The packet is lost halfway through the asset's transfer.
  const lossAt = lostSeg.end - asset.transferMs / 2;
  const sharedTransport = protocol === "h2"; // one TCP stream under every HTTP/2 stream
  const stalled: string[] = [];
  const shift = (seg: Segment) => {
    seg.end += LOSS_STALL_MS;
    stalled.push(seg.asset!);
  };

  // QUIC (h3) stalls only the stream that lost the packet; HTTP/1.x only that connection's
  // current request; HTTP/2 every stream with bytes in flight on the one TCP connection.
  const inFlight = lostConn.segments.filter(
    (s) => s.kind === "request" && (s === lostSeg || (sharedTransport && s.start <= lossAt && s.end > lossAt)),
  );
  for (const seg of inFlight) shift(seg);
  lostConn.segments.push({ kind: "stall", start: lossAt, end: lossAt + LOSS_STALL_MS });

  // On an HTTP/1.x connection, the requests queued behind it start later too.
  if (!sharedTransport && protocol !== "h3") {
    for (const seg of lostConn.segments) {
      if (seg.kind === "request" && seg.start >= lostSeg.end - LOSS_STALL_MS && seg !== lostSeg) {
        seg.start += LOSS_STALL_MS;
        shift(seg);
      }
    }
  }
  return stalled;
}

/** The whole page load over one protocol, optionally with one lost packet. */
export function loadPage(protocol: Protocol, lossy: boolean): PageLoad {
  const conns: Conn[] = [];
  let handshakes = 0;

  if (protocol === "h2" || protocol === "h3") {
    const tcp = protocol === "h2";
    const c = newConn(tcp ? "TCP connection" : "QUIC connection", 0, tcp ? TCP_TLS_HANDSHAKE_MS : QUIC_HANDSHAKE_MS, tcp);
    handshakes = 1;
    place(c, HTML, 0);
    const discovered = c.freeAt;
    // Every subresource goes out at once as its own stream; none waits for another.
    for (const a of SUBRESOURCES) c.segments.push({ kind: "request", start: discovered, end: discovered + requestMs(a), asset: a.name, assetKind: a.kind });
    conns.push(c);
  } else if (protocol === "h1.0") {
    // One request per connection: each pays its own handshake, up to six at a time.
    const first = newConn("conn 1", 0, TCP_TLS_HANDSHAKE_MS, true);
    handshakes++;
    place(first, HTML, 0);
    conns.push(first);
    const discovered = first.freeAt;
    const slotFreeAt = Array<number>(CONNECTIONS_PER_ORIGIN).fill(discovered);
    SUBRESOURCES.forEach((a) => {
      const slot = slotFreeAt.indexOf(Math.min(...slotFreeAt));
      const c = newConn(`conn ${conns.length + 1}`, slotFreeAt[slot], TCP_TLS_HANDSHAKE_MS, true);
      handshakes++;
      if (slotFreeAt[slot] > discovered) c.segments.unshift({ kind: "queued", start: discovered, end: slotFreeAt[slot], asset: a.name, assetKind: a.kind });
      place(c, a, slotFreeAt[slot]);
      slotFreeAt[slot] = c.freeAt;
      conns.push(c);
    });
  } else {
    // HTTP/1.1: up to six persistent connections per origin, one request at a time on each.
    const origins = protocol === "h1.1-sharded" ? ["example.com", "static.example.com"] : ["example.com"];
    const first = newConn(`${origins[0]} #1`, 0, TCP_TLS_HANDSHAKE_MS, true);
    handshakes++;
    place(first, HTML, 0);
    const discovered = first.freeAt;
    const pools = origins.map((o, i) => {
      const pool = i === 0 ? [first] : [];
      while (pool.length < CONNECTIONS_PER_ORIGIN) {
        pool.push(newConn(`${o} #${pool.length + 1}`, discovered, TCP_TLS_HANDSHAKE_MS, true));
        handshakes++;
      }
      return pool;
    });
    SUBRESOURCES.forEach((a, i) => {
      // Sharding sends the static assets to the second hostname; the HTML’s own API stays home.
      const pool = pools[origins.length > 1 && a.kind !== "api" && i % 2 === 1 ? 1 : 0];
      const c = pool.reduce((best, x) => (x.freeAt < best.freeAt ? x : best));
      place(c, a, discovered);
    });
    for (const pool of pools) conns.push(...pool.filter((c) => c.segments.some((s) => s.kind === "request")));
    handshakes = conns.length;
  }

  const stalled = lossy ? applyLoss(conns, protocol) : [];
  const totalMs = Math.max(...conns.flatMap((c) => c.segments.filter((s) => s.kind === "request").map((s) => s.end)));
  return {
    rows: conns.map((c) => ({ label: c.label, segments: c.segments })),
    totalMs,
    connections: conns.length,
    handshakes,
    stalled: [...new Set(stalled)],
  };
}
