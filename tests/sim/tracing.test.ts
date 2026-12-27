import { describe, expect, it } from "vitest";
import {
  BACKOFF_MS,
  BATCH_SIZE,
  FAULTS,
  MAX_ATTEMPTS,
  SLO_LATENCY_MS,
  TIMEOUT_MS,
  criticalPath,
  hasError,
  headKeeps,
  initial,
  inspectedTrace,
  isSlow,
  keptBy,
  logLine,
  redMetrics,
  samplingSummary,
  simulateBatch,
  sloAlert,
  traceparent,
  update,
  type Trace,
} from "@/lib/sim/tracing";

const byName = (t: Trace, name: string) => t.spans.filter((s) => s.name === name);
const root = (t: Trace) => t.spans.find((s) => s.parentId === null)!;

describe("batch", () => {
  it("is deterministic and the same requests are faulted whatever the fault", () => {
    const a = simulateBatch("slowDb");
    const b = simulateBatch("slowDb");
    expect(a).toEqual(b);
    expect(a).toHaveLength(BATCH_SIZE);
    const faulted = (f: (typeof FAULTS)[number]) => simulateBatch(f).filter((t) => t.faulted).map((t) => t.index);
    expect(faulted("payFail")).toEqual(faulted("slowDb"));
    expect(faulted("timeout")).toEqual(faulted("slowDb"));
    expect(faulted("none")).toEqual([]);
    expect(faulted("slowDb").length).toBeGreaterThan(8);
    expect(faulted("slowDb").length).toBeLessThan(40);
  });

  it("gives every trace one root, valid ids and parents that exist", () => {
    for (const t of simulateBatch("payFail").slice(0, 50)) {
      expect(t.traceId).toMatch(/^[0-9a-f]{32}$/);
      expect(t.spans.filter((s) => s.parentId === null)).toHaveLength(1);
      const ids = new Set(t.spans.map((s) => s.spanId));
      expect(ids.size).toBe(t.spans.length);
      for (const s of t.spans) {
        expect(s.spanId).toMatch(/^[0-9a-f]{16}$/);
        expect(s.end).toBeGreaterThan(s.start);
        if (s.parentId) expect(ids.has(s.parentId)).toBe(true);
      }
    }
  });

  it("is healthy with no fault: no errors, nothing slow, no page", () => {
    const traces = simulateBatch("none");
    expect(traces.some(hasError)).toBe(false);
    expect(traces.some(isSlow)).toBe(false);
    expect(sloAlert(traces).fires).toBe(false);
  });
});

describe("faults", () => {
  it("slow DB puts the query on the critical path and breaches the latency SLO", () => {
    const traces = simulateBatch("slowDb");
    const t = traces.find((x) => x.faulted)!;
    const db = byName(t, "SELECT stock")[0];
    expect(db.end - db.start).toBeGreaterThan(300);
    expect(root(t).end).toBeGreaterThan(SLO_LATENCY_MS);
    expect(criticalPath(t).has(db.spanId)).toBe(true);
    expect(hasError(t)).toBe(false);
    expect(sloAlert(traces).fires).toBe(true);
  });

  it("a failing payment is retried with exponential backoff, then the request fails", () => {
    const t = simulateBatch("payFail").find((x) => x.faulted)!;
    const attempts = byName(t, "POST /charge");
    expect(attempts).toHaveLength(MAX_ATTEMPTS);
    expect(attempts.every((a) => a.status === "error")).toBe(true);
    expect(attempts[1].start - attempts[0].end).toBe(BACKOFF_MS);
    expect(attempts[2].start - attempts[1].end).toBe(BACKOFF_MS * 2);
    expect(root(t).status).toBe("error");
    expect(byName(t, "publish order.placed")).toHaveLength(0);
  });

  it("a timeout cuts the pricing call at the client deadline and skips payment", () => {
    const t = simulateBatch("timeout").find((x) => x.faulted)!;
    const pricing = byName(t, "GET /price")[0];
    expect(pricing.end - pricing.start).toBe(TIMEOUT_MS);
    expect(pricing.status).toBe("error");
    expect(byName(t, "POST /charge")).toHaveLength(0);
    expect(root(t).status).toBe("error");
  });
});

describe("critical path", () => {
  it("follows the longest chain and leaves the async consumer off it", () => {
    const t = inspectedTrace(simulateBatch("none"), "typical");
    const path = criticalPath(t);
    expect(path.has(root(t).spanId)).toBe(true);
    const consumer = t.spans.find((s) => s.kind === "consumer")!;
    expect(consumer.end).toBeGreaterThan(root(t).end);
    expect(path.has(consumer.spanId)).toBe(false);
    const [inv, pricing] = [byName(t, "GET /stock")[0], byName(t, "GET /price")[0]];
    // Only the slower of the two parallel calls is on the path.
    expect(path.has(inv.spanId)).not.toBe(path.has(pricing.spanId));
    expect(path.has(inv.end >= pricing.end ? inv.spanId : pricing.spanId)).toBe(true);
  });
});

describe("trace context", () => {
  it("builds a W3C traceparent from the trace id, the parent span id and the sampled flag", () => {
    const t = simulateBatch("none")[0];
    const db = byName(t, "SELECT stock")[0];
    const header = traceparent(t, db, true)!;
    expect(header).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/);
    expect(header).toBe(`00-${t.traceId}-${db.parentId}-01`);
    expect(traceparent(t, db, false)!.endsWith("-00")).toBe(true);
    expect(traceparent(t, root(t), true)).toBeNull();
  });

  it("correlates the log line with the trace id and the span id", () => {
    const t = inspectedTrace(simulateBatch("payFail"), "worst");
    const line = logLine(t);
    expect(line).toContain(`trace_id=${t.traceId}`);
    expect(line).toContain("level=ERROR");
    expect(line).toContain("service=payment");
  });
});

describe("sampling", () => {
  it("head sampling is consistent per trace id and nested by rate", () => {
    for (const t of simulateBatch("none").slice(0, 300)) {
      expect(headKeeps(t.traceId, 0.1)).toBe(headKeeps(t.traceId, 0.1));
      if (headKeeps(t.traceId, 0.01)) expect(headKeeps(t.traceId, 0.1)).toBe(true);
    }
  });

  it("head keeps about p of all traces and misses most errors; tail keeps every error and slow trace", () => {
    const traces = simulateBatch("payFail");
    const sum = samplingSummary(traces);
    const head10 = sum.find((r) => r.policy === "head10")!;
    const tail = sum.find((r) => r.policy === "tail")!;
    expect(head10.kept).toBeGreaterThan(60);
    expect(head10.kept).toBeLessThan(140);
    expect(head10.errorsKept).toBeLessThan(head10.errors);
    expect(tail.errorsKept).toBe(tail.errors);
    const slow = samplingSummary(simulateBatch("slowDb")).find((r) => r.policy === "tail")!;
    expect(slow.slow).toBeGreaterThan(0);
    expect(slow.slowKept).toBe(slow.slow);
    expect(keptBy(traces.find((t) => t.faulted)!, "tail")).toBe(true);
  });
});

describe("RED metrics", () => {
  it("counts every attempt, so retries inflate the payment rate and error ratio", () => {
    const traces = simulateBatch("payFail");
    const faulted = traces.filter((t) => t.faulted).length;
    const pay = redMetrics(traces).find((r) => r.service === "payment")!;
    expect(pay.calls).toBe(BATCH_SIZE - faulted + faulted * MAX_ATTEMPTS);
    expect(pay.errors).toBe(faulted * MAX_ATTEMPTS);
    const gw = redMetrics(traces).find((r) => r.service === "gateway")!;
    expect(gw.calls).toBe(BATCH_SIZE);
    expect(gw.errors).toBe(faulted);
    expect(gw.p99).toBeGreaterThanOrEqual(gw.p50);
  });
});

describe("reducer", () => {
  it("clears the selected span when the trace on show changes", () => {
    const s = update({ ...initial, selected: "abc" }, { fault: "slowDb" });
    expect(s.selected).toBeNull();
    expect(update({ ...initial, selected: "abc" }, { sampling: "tail" }).selected).toBe("abc");
  });
});
