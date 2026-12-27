/**
 * Distributed tracing over one batch of checkout requests. Every request becomes a trace of
 * spans (gateway → auth, then inventory ∥ pricing, then payment, then an async publish to a
 * queue that a worker consumes). From the same batch we derive what each sampling policy keeps,
 * RED metrics per service, the critical path of one trace, its W3C traceparent headers, a
 * correlated log line and whether an SLO burn-rate page fires. Durations are illustrative.
 */

export const BATCH_SIZE = 1000;
/** Share of requests the injected fault hits (illustrative). */
export const FAULT_RATE = 0.02;
/** Pricing client deadline when the timeout fault is on. */
export const TIMEOUT_MS = 250;
/** Payment attempts (1 try + 2 retries), with exponential backoff between them. */
export const MAX_ATTEMPTS = 3;
export const BACKOFF_MS = 25;
/** Extra time the slow-DB fault adds to the query. */
export const SLOW_DB_EXTRA_MS = 400;
/** The SLO: 99.9% of checkouts succeed within 400 ms (illustrative). */
export const SLO_LATENCY_MS = 400;
export const SLO_TARGET = 0.999;
/** Burn rate that pages in the SRE workbook's fast-burn rule (2% of a 30-day budget in 1 hour). */
export const PAGE_BURN_RATE = 14.4;
/** The batch is treated as one window of this many seconds, for the rate column. */
export const WINDOW_S = 60;
/** Tail policy also keeps this share of ordinary traces, as a baseline. */
export const TAIL_BASELINE = 0.01;

const SEED = 20_100_401;
const SPIKE_RATE = 0.01;

export const FAULTS = ["none", "slowDb", "payFail", "timeout"] as const;
export type Fault = (typeof FAULTS)[number];
export const SAMPLINGS = ["head1", "head10", "tail"] as const;
export type Sampling = (typeof SAMPLINGS)[number];
export const SAMPLING_LABEL: Record<Sampling, string> = { head1: "Head 1%", head10: "Head 10%", tail: "Tail" };
export type View = "typical" | "worst";

export const SERVICES = ["gateway", "auth", "inventory", "postgres", "pricing", "payment", "worker"] as const;
export type Service = (typeof SERVICES)[number];
export type SpanKind = "server" | "client" | "internal" | "producer" | "consumer";

export type Span = {
  spanId: string;
  parentId: string | null;
  service: Service;
  name: string;
  kind: SpanKind;
  start: number;
  end: number;
  status: "unset" | "error";
  note?: string;
};

export type Trace = { index: number; traceId: string; faulted: boolean; spans: Span[] };

/** Which computed output sits under the waterfall. */
export type Panel = "span" | "sampling" | "red";
export type TracingState = { fault: Fault; sampling: Sampling; view: View; panel: Panel; selected: string | null };
export const initial: TracingState = { fault: "payFail", sampling: "head10", view: "worst", panel: "span", selected: null };

/** Patch reducer; a change of fault or view shows another trace, so the selected span is cleared. */
export function update(s: TracingState, patch: Partial<TracingState>): TracingState {
  const next = { ...s, ...patch };
  if (("fault" in patch && patch.fault !== s.fault) || ("view" in patch && patch.view !== s.view)) {
    if (!("selected" in patch)) next.selected = null;
  }
  return next;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexId(rand: () => number, chars: number) {
  const id = Array.from({ length: chars }, () => Math.floor(rand() * 16).toString(16)).join("");
  // All-zero ids are invalid in W3C Trace Context.
  return /^0+$/.test(id) ? id.slice(0, -1) + "1" : id;
}

/** One request. Random draws happen in a fixed order, so the same requests are faulted under every fault. */
export function makeTrace(index: number, fault: Fault): Trace {
  const rand = mulberry32(SEED + index * 7919);
  const traceId = hexId(rand, 32);
  const faulted = rand() < FAULT_RATE && fault !== "none";
  const d = (base: number) => {
    const u = rand();
    const spike = rand() < SPIKE_RATE ? 3 : 1;
    return Math.max(1, Math.round(base * (0.8 + 0.4 * u) * spike));
  };
  const t = {
    auth: d(15), invPre: d(5), db: d(20), invPost: d(5), pricing: d(25),
    pay: [d(40), d(40), d(40)], publish: d(2), lag: d(40), work: d(30),
  };
  const ids = Array.from({ length: 12 }, () => hexId(rand, 16));
  let next = 0;
  const id = () => ids[next++];

  const spans: Span[] = [];
  const add = (s: Omit<Span, "spanId" | "status"> & { status?: Span["status"] }) => {
    const span: Span = { status: "unset", ...s, spanId: id() };
    spans.push(span);
    return span;
  };

  const root = add({ parentId: null, service: "gateway", name: "GET /checkout", kind: "server", start: 0, end: 0 });
  const auth = add({ parentId: root.spanId, service: "auth", name: "POST /verify", kind: "server", start: 1, end: 1 + t.auth });

  const t1 = auth.end + 1;
  const db = fault === "slowDb" && faulted ? t.db + SLOW_DB_EXTRA_MS : t.db;
  const inv = add({ parentId: root.spanId, service: "inventory", name: "GET /stock", kind: "server", start: t1, end: t1 + t.invPre + db + t.invPost });
  add({
    parentId: inv.spanId, service: "postgres", name: "SELECT stock", kind: "client",
    start: t1 + t.invPre, end: t1 + t.invPre + db, note: db > 100 ? `slow query ${db} ms` : undefined,
  });

  const finish = (end: number, error: boolean) => {
    root.end = end;
    if (error) root.status = "error";
    return { index, traceId, faulted, spans };
  };

  if (fault === "timeout" && faulted) {
    add({ parentId: root.spanId, service: "pricing", name: "GET /price", kind: "server", start: t1, end: t1 + TIMEOUT_MS, status: "error", note: `timed out after ${TIMEOUT_MS} ms` });
    root.note = "504 Gateway Timeout";
    return finish(Math.max(t1 + TIMEOUT_MS, inv.end) + 1, true);
  }
  const pricing = add({ parentId: root.spanId, service: "pricing", name: "GET /price", kind: "server", start: t1, end: t1 + t.pricing });

  let s = Math.max(inv.end, pricing.end) + 1;
  const failing = fault === "payFail" && faulted;
  let last: Span | null = null;
  for (let k = 0; k < (failing ? MAX_ATTEMPTS : 1); k++) {
    if (last) s = last.end + BACKOFF_MS * 2 ** (k - 1);
    last = add({
      parentId: root.spanId, service: "payment", name: "POST /charge", kind: "server", start: s, end: s + t.pay[k],
      status: failing ? "error" : "unset", note: failing ? `503 attempt ${k + 1}/${MAX_ATTEMPTS}` : undefined,
    });
  }
  if (failing) {
    root.note = "502 Bad Gateway";
    return finish(last!.end + 1, true);
  }

  const t3 = last!.end + 1;
  const publish = add({ parentId: root.spanId, service: "gateway", name: "publish order.placed", kind: "producer", start: t3, end: t3 + t.publish });
  add({ parentId: publish.spanId, service: "worker", name: "process order.placed", kind: "consumer", start: publish.end + t.lag, end: publish.end + t.lag + t.work });
  return finish(publish.end + 1, false);
}

const batches = new Map<Fault, Trace[]>();
export function simulateBatch(fault: Fault): Trace[] {
  let batch = batches.get(fault);
  if (!batch) {
    batch = Array.from({ length: BATCH_SIZE }, (_, i) => makeTrace(i, fault));
    batches.set(fault, batch);
  }
  return batch;
}

export const rootOf = (t: Trace) => t.spans.find((s) => s.parentId === null)!;
export const durationOf = (t: Trace) => rootOf(t).end;
export const hasError = (t: Trace) => t.spans.some((s) => s.status === "error");
export const isSlow = (t: Trace) => durationOf(t) > SLO_LATENCY_MS;

/**
 * Consistent probability (head) sampling: keep a trace when the low 52 bits of its trace id,
 * read as a fraction of 2^52, fall below p. Every service computes the same answer from the id
 * alone, and a trace kept at 1% is also kept at 10%.
 */
export function headKeeps(traceId: string, p: number): boolean {
  return parseInt(traceId.slice(-13), 16) / 2 ** 52 < p;
}

/** Tail policy: decided after the whole trace arrived. Keep errors, slow traces and a 1% baseline. */
export function keptBy(t: Trace, sampling: Sampling): boolean {
  if (sampling === "head1") return headKeeps(t.traceId, 0.01);
  if (sampling === "head10") return headKeeps(t.traceId, 0.1);
  return hasError(t) || isSlow(t) || headKeeps(t.traceId, TAIL_BASELINE);
}

export type SamplingRow = { policy: Sampling; kept: number; errors: number; errorsKept: number; slow: number; slowKept: number };
export function samplingSummary(traces: Trace[]): SamplingRow[] {
  return SAMPLINGS.map((policy) => {
    const row: SamplingRow = { policy, kept: 0, errors: 0, errorsKept: 0, slow: 0, slowKept: 0 };
    for (const t of traces) {
      const kept = keptBy(t, policy);
      const err = hasError(t);
      const slow = isSlow(t);
      row.kept += kept ? 1 : 0;
      row.errors += err ? 1 : 0;
      row.errorsKept += err && kept ? 1 : 0;
      row.slow += slow ? 1 : 0;
      row.slowKept += slow && kept ? 1 : 0;
    }
    return row;
  });
}

/**
 * Critical path: from a span's end, walk back to the child that finished last before that point,
 * recurse into it, then continue from that child's start. Children that end after their parent
 * (the async consumer) never hold the parent up, so they are skipped.
 */
export function criticalPath(t: Trace): Set<string> {
  const path = new Set<string>();
  const walk = (span: Span) => {
    path.add(span.spanId);
    const kids = t.spans.filter((c) => c.parentId === span.spanId && c.end <= span.end);
    let cursor = span.end;
    for (;;) {
      const candidates = kids.filter((c) => c.end <= cursor);
      if (candidates.length === 0) break;
      const c = candidates.reduce((a, b) => (b.end > a.end ? b : a));
      walk(c);
      cursor = c.start;
    }
  };
  walk(rootOf(t));
  return path;
}

/**
 * The traceparent header the parent sent with this span's call: version-traceid-parentid-flags.
 * The root span received none (the browser started the trace), so it gets null.
 */
export function traceparent(t: Trace, span: Span, sampled: boolean): string | null {
  if (!span.parentId) return null;
  return `00-${t.traceId}-${span.parentId}-${sampled ? "01" : "00"}`;
}

/** The sampled flag the gateway puts on outgoing calls: head decides now; tail records everything and decides later. */
export const sampledFlag = (t: Trace, sampling: Sampling) => (sampling === "tail" ? true : keptBy(t, sampling));

function nearestRank(values: number[], p: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length, Math.max(1, Math.ceil(p * sorted.length))) - 1];
}

export type RedRow = { service: Service; calls: number; rate: number; errors: number; errorPct: number; p50: number; p99: number };
/** RED per service from the same spans: calls served (server, consumer, or DB client spans), errors and duration percentiles. */
export function redMetrics(traces: Trace[]): RedRow[] {
  const durations = new Map<Service, number[]>(SERVICES.map((s) => [s, []]));
  const errors = new Map<Service, number>(SERVICES.map((s) => [s, 0]));
  for (const t of traces) {
    for (const s of t.spans) {
      if (s.kind === "producer" || s.kind === "internal") continue;
      durations.get(s.service)!.push(s.end - s.start);
      if (s.status === "error") errors.set(s.service, errors.get(s.service)! + 1);
    }
  }
  return SERVICES.map((service) => {
    const d = durations.get(service)!;
    const e = errors.get(service)!;
    return {
      service, calls: d.length, rate: Math.round((d.length / WINDOW_S) * 10) / 10,
      errors: e, errorPct: d.length ? Math.round((e / d.length) * 1000) / 10 : 0,
      p50: nearestRank(d, 0.5), p99: nearestRank(d, 0.99),
    };
  });
}

export type SloAlert = { bad: number; total: number; badFraction: number; burnRate: number; fires: boolean };
/** Bad = failed or slower than the SLO latency. Burn rate = bad fraction ÷ error budget (1 − target). */
export function sloAlert(traces: Trace[]): SloAlert {
  const bad = traces.filter((t) => rootOf(t).status === "error" || isSlow(t)).length;
  const badFraction = bad / traces.length;
  const burnRate = Math.round((badFraction / (1 - SLO_TARGET)) * 10) / 10;
  return { bad, total: traces.length, badFraction, burnRate, fires: burnRate >= PAGE_BURN_RATE };
}

/** Typical = median-duration healthy request; worst = first faulted request, else the slowest. */
export function inspectedTrace(traces: Trace[], view: View): Trace {
  if (view === "worst") {
    return traces.find((t) => t.faulted) ?? traces.reduce((a, b) => (durationOf(b) > durationOf(a) ? b : a));
  }
  const healthy = traces.filter((t) => !t.faulted).sort((a, b) => durationOf(a) - durationOf(b) || a.index - b.index);
  return healthy[Math.floor(healthy.length / 2)];
}

/** The span a log line (and the default selection) is about: the last failing span, else a noted one, else the root. */
export function focusSpan(t: Trace): Span {
  const errors = t.spans.filter((s) => s.status === "error" && s.parentId);
  if (errors.length) return errors[errors.length - 1];
  return t.spans.find((s) => s.note) ?? rootOf(t);
}

/** A structured log line carrying the trace and span ids, so a log search can jump to the trace. */
export function logLine(t: Trace): string {
  const s = focusSpan(t);
  const level = s.status === "error" ? "ERROR" : s.note ? "WARN" : "INFO";
  const msg = s.note ?? `checkout ok in ${durationOf(t)} ms`;
  return `level=${level} service=${s.service} trace_id=${t.traceId} span_id=${s.spanId} msg="${msg}"`;
}
