/**
 * Tomcat's NIO connector, reduced to the numbers that matter: a worker pool with an unbounded task
 * queue in front of it (requests wait, they are not refused), and connection limits (max-connections,
 * then accept-count) that do refuse. Idle keep-alive connections cost no worker. Pure and
 * deterministic: arrivals are evenly spaced, so the same inputs always give the same queue.
 */

/** Spring Boot 3 defaults (Tomcat 10.1, NIO). */
export const DEFAULT_MAX_THREADS = 200;
export const DEFAULT_MAX_CONNECTIONS = 8192;
export const DEFAULT_ACCEPT_COUNT = 100;

/** How long the load runs for, and how finely the timeline is sampled. */
export const HORIZON_MS = 10_000;
export const BINS = 100;
/** A "slow" request, e.g. a call to a hung dependency. */
export const SLOW_MS = 5_000;

export type LoadParams = {
  /** server.tomcat.threads.max (ignored when `virtual`). */
  threads: number;
  /** How long a normal request holds its thread. */
  durationMs: number;
  /** Arrivals per second, evenly spaced. */
  rate: number;
  /** Fraction (0 to 1) of requests that take SLOW_MS instead. */
  slowShare: number;
  /** spring.threads.virtual.enabled: every request gets its own thread, so there is no pool to exhaust. */
  virtual: boolean;
};

export type LoadResult = {
  requests: number;
  /** Seconds-worth of timeline: busy workers and queued requests at each of BINS sample times. */
  busy: number[];
  queued: number[];
  peakBusy: number;
  peakQueued: number;
  /** Time a request waits in the pool's queue before a worker takes it. */
  waitP50Ms: number;
  waitP99Ms: number;
  waitMaxMs: number;
  /** wait + processing. */
  latencyP50Ms: number;
  latencyP99Ms: number;
  /** When the last request finishes, measured from the first arrival. */
  drainMs: number;
  /** Requests per second the pool can sustain at this mix of fast and slow requests (Infinity when virtual). */
  capacity: number;
  /** Offered load over capacity: at or above 1 the queue only grows. */
  utilisation: number;
  verdict: "ok" | "queueing" | "overload";
  caption: string;
};

/** A request is slow when the running count floor(i * share) steps up: share 0.25 means every 4th. */
export function isSlow(index: number, slowShare: number): boolean {
  return Math.floor((index + 1) * slowShare + 1e-9) > Math.floor(index * slowShare + 1e-9);
}

/** Smallest-first heap of numbers, enough for "which worker frees up next". */
class MinHeap {
  private a: number[] = [];
  get size() {
    return this.a.length;
  }
  push(v: number) {
    const a = this.a;
    a.push(v);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= a[i]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop() as number;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l] < a[m]) m = l;
        if (r < a.length && a[r] < a[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

/** Runs the arrivals through a FIFO worker pool of `threads` (or no limit when virtual) and measures the queue. */
export function simulate(p: LoadParams): LoadResult {
  const n = Math.floor((p.rate * HORIZON_MS) / 1000);
  const binMs = HORIZON_MS / BINS;
  const workers = p.virtual ? Infinity : Math.max(1, p.threads);
  const heap = new MinHeap();
  const busyDiff = new Array<number>(BINS + 1).fill(0);
  const queuedDiff = new Array<number>(BINS + 1).fill(0);
  const waits: number[] = [];
  const latencies: number[] = [];
  let drain = 0;

  const mark = (diff: number[], from: number, to: number) => {
    const a = Math.min(BINS, Math.max(0, Math.ceil(from / binMs)));
    const b = Math.min(BINS, Math.max(0, Math.ceil(to / binMs)));
    if (b > a) {
      diff[a] += 1;
      diff[b] -= 1;
    }
  };

  for (let i = 0; i < n; i++) {
    const arrival = (i * 1000) / p.rate;
    const dur = isSlow(i, p.slowShare) ? SLOW_MS : p.durationMs;
    let start = arrival;
    if (workers !== Infinity) {
      if (heap.size < workers) start = arrival;
      else start = Math.max(arrival, heap.pop());
      heap.push(start + dur);
    }
    const end = start + dur;
    waits.push(start - arrival);
    latencies.push(end - arrival);
    drain = Math.max(drain, end);
    mark(queuedDiff, arrival, start);
    mark(busyDiff, start, end);
  }

  const busy: number[] = [];
  const queued: number[] = [];
  let b = 0;
  let q = 0;
  for (let k = 0; k < BINS; k++) {
    b += busyDiff[k];
    q += queuedDiff[k];
    busy.push(b);
    queued.push(q);
  }
  waits.sort((x, y) => x - y);
  latencies.sort((x, y) => x - y);

  const avgDur = (1 - p.slowShare) * p.durationMs + p.slowShare * SLOW_MS;
  const capacity = workers === Infinity ? Infinity : (workers * 1000) / avgDur;
  const utilisation = workers === Infinity ? 0 : (p.rate * avgDur) / (workers * 1000);
  const waitMax = waits.at(-1) ?? 0;
  const peakQueued = Math.max(0, ...queued);
  const peakBusy = Math.max(0, ...busy);

  const verdict: LoadResult["verdict"] = utilisation >= 1 ? "overload" : waitMax > 0 ? "queueing" : "ok";
  let caption: string;
  if (p.virtual) {
    caption =
      "Virtual threads: every request gets its own thread the moment it arrives, so there is no worker queue. The limit moves to whatever the requests wait on, such as a 10-connection database pool.";
  } else if (verdict === "ok") {
    caption = `${p.threads} workers are enough: at most ${peakBusy} are ever busy and nothing waits for a thread.`;
  } else if (verdict === "queueing") {
    caption = `The pool is not overloaded on average (${Math.round(utilisation * 100)}% busy), but the slow requests are holding workers, so some requests wait up to ${Math.round(waitMax)} ms.`;
  } else {
    caption = `Arrivals (${p.rate}/s) exceed what ${p.threads} workers can finish (${Math.floor(capacity)}/s): the queue only grows, to ${peakQueued} waiting by the end of the window. Nothing is refused; everything just gets slower.`;
  }

  return {
    requests: n,
    busy,
    queued,
    peakBusy,
    peakQueued,
    waitP50Ms: percentile(waits, 0.5),
    waitP99Ms: percentile(waits, 0.99),
    waitMaxMs: waitMax,
    latencyP50Ms: percentile(latencies, 0.5),
    latencyP99Ms: percentile(latencies, 0.99),
    drainMs: drain,
    capacity,
    utilisation,
    verdict,
    caption,
  };
}

export type ConnectionParams = {
  /** Open keep-alive connections. */
  open: number;
  /** Share (0 to 1) of them with a request in flight right now. */
  activeShare: number;
  threads: number;
  maxConnections: number;
  acceptCount: number;
  virtual: boolean;
};

export type ConnectionState = {
  /** Sockets Tomcat accepted and its pollers watch. */
  accepted: number;
  /** Connections waiting in the OS backlog (accept-count). */
  backlog: number;
  /** Connections turned away. */
  refused: number;
  idle: number;
  /** Accepted connections with a request in flight. */
  active: number;
  busyWorkers: number;
  /** Requests waiting in the worker pool's queue. */
  queued: number;
  caption: string;
};

/**
 * Connections and workers are separate resources: max-connections bounds sockets, then accept-count
 * bounds the OS backlog, and refusals begin after that. Only active connections need a worker.
 */
export function connectionState(p: ConnectionParams): ConnectionState {
  const accepted = Math.min(p.open, p.maxConnections);
  const backlog = Math.min(Math.max(p.open - p.maxConnections, 0), p.acceptCount);
  const refused = Math.max(p.open - p.maxConnections - p.acceptCount, 0);
  const active = Math.round(accepted * p.activeShare);
  const idle = accepted - active;
  const busyWorkers = p.virtual ? 0 : Math.min(active, p.threads);
  const queued = p.virtual ? 0 : Math.max(active - p.threads, 0);

  let caption: string;
  if (refused > 0) {
    caption = `${refused.toLocaleString("en-US")} connections are refused: ${p.maxConnections.toLocaleString("en-US")} sockets are open and the ${p.acceptCount}-deep backlog is full. This is the only place Tomcat says no.`;
  } else if (backlog > 0) {
    caption = `max-connections is reached, so ${backlog} connections wait in the OS backlog; the acceptor stops calling accept() until one closes.`;
  } else if (queued > 0) {
    caption = `${idle.toLocaleString("en-US")} idle connections cost no worker at all. But ${active.toLocaleString("en-US")} are active and only ${p.threads} workers exist, so ${queued.toLocaleString("en-US")} requests queue.`;
  } else if (p.virtual) {
    caption = `With virtual threads each of the ${active.toLocaleString("en-US")} active requests runs on its own thread; the platform worker pool is not involved.`;
  } else {
    caption = `${accepted.toLocaleString("en-US")} open connections, ${idle.toLocaleString("en-US")} of them idle, need just ${busyWorkers} workers: connections and threads are separate resources.`;
  }
  return { accepted, backlog, refused, idle, active, busyWorkers, queued, caption };
}

export type NioRole = "client" | "backlog" | "acceptor" | "poller" | "queue" | "worker";

export type NioFrame = {
  title: string;
  caption: string;
  /** Boxes lit in this frame. */
  active: NioRole[];
};

/** The life of one connection and one request through acceptor, poller and worker pool. */
export function nioFrames(): NioFrame[] {
  return [
    {
      title: "A client connects",
      caption: "The kernel completes the TCP handshake and parks the connection in the OS backlog (up to accept-count when max-connections is reached).",
      active: ["client", "backlog"],
    },
    {
      title: "The acceptor accepts it",
      caption: "The single acceptor thread calls accept(), turns the connection into a socket and registers it with a poller. No worker is involved.",
      active: ["backlog", "acceptor", "poller"],
    },
    {
      title: "The connection sits idle",
      caption: "The poller blocks in epoll_wait(), using no CPU, watching thousands of sockets. Idle keep-alive connections hold a file descriptor and buffers, never a worker.",
      active: ["poller"],
    },
    {
      title: "Bytes arrive",
      caption: "The kernel marks the socket ready and wakes the poller, which learns only which sockets are ready. It does not read or parse anything.",
      active: ["client", "poller"],
    },
    {
      title: "The poller hands it over",
      caption: "The ready socket goes to the worker pool as a task. If every worker is busy, it waits in the pool's task queue, which is effectively unbounded: nothing is refused here, it just waits.",
      active: ["poller", "queue"],
    },
    {
      title: "A worker runs the request",
      caption: "A free worker reads the bytes, parses the HTTP request and runs DispatcherServlet, the controller, the service and the repository. It holds the thread for the whole request, including time spent waiting on the database.",
      active: ["queue", "worker"],
    },
    {
      title: "The response goes out",
      caption: "The worker writes the response, hands the socket back to the poller and returns to the pool. The connection stays open for the next request (keep-alive).",
      active: ["worker", "poller", "client"],
    },
  ];
}

/** Compact count: 8192 -> "8,192". */
export function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
