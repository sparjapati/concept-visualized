import { describe, expect, it } from "vitest";
import {
  HIERARCHY,
  LOCALS,
  PROFILES,
  THROWN,
  WHERES,
  clientBody,
  initialConfig,
  resolve,
  type Advice,
  type Config,
} from "@/lib/sim/exception-handlers";

const off: Advice = { profile: "off", reh: false, order: "none" };
function cfg(patch: Partial<Config>): Config {
  return { ...initialConfig(), local: "none", a: off, b: off, ...patch };
}
const adv = (profile: Advice["profile"], order: Advice["order"] = 1, reh = false): Advice => ({ profile, reh, order });

describe("class distance inside one bean", () => {
  it("picks the closest type: OrderNotFound beats ClientFault beats RuntimeException beats Exception", () => {
    const all = cfg({ a: adv("domain-catchall") });
    const r = resolve(all);
    expect(r.chosen).toMatchObject({ declared: "ClientFaultException", distance: 1 });
    expect(r.steps.find((s) => s.candidates.length > 1)?.candidates.map((c) => [c.declared, c.distance])).toEqual([
      ["ClientFaultException", 1],
      ["Exception", 3],
    ]);
    expect(resolve(cfg({ a: adv("order") })).chosen).toMatchObject({ declared: "OrderNotFoundException", distance: 0 });
    expect(resolve(cfg({ a: adv("runtime") })).chosen).toMatchObject({ declared: "RuntimeException", distance: 2 });
    expect(resolve(cfg({ a: adv("catchall") })).chosen).toMatchObject({ declared: "Exception", distance: 3 });
  });

  it("measures distance along the real superclass chain", () => {
    expect(HIERARCHY.OrderNotFoundException.indexOf("Exception")).toBe(3);
    expect(HIERARCHY.ResponseStatusException.indexOf("ErrorResponseException")).toBe(1);
  });

  it("gives the status the handler sets: 404 for a missing order, 400 for other client faults, 500 for the catch-all", () => {
    expect(resolve(cfg({ a: adv("domain") })).status).toBe(404);
    expect(resolve(cfg({ a: adv("domain"), thrown: "ClientFaultException" })).status).toBe(400);
    expect(resolve(cfg({ a: adv("catchall") })).status).toBe(500);
  });
});

describe("local handlers first", () => {
  it("beats every advice, even a closer type in an advice", () => {
    const r = resolve(cfg({ local: "runtime", a: adv("order") }));
    expect(r.chosen?.bean).toBe("OrderController (local)");
    expect(r.chosen?.declared).toBe("RuntimeException");
    expect(r.shadowed.some((s) => s.includes("Advice A"))).toBe(true);
    expect(r.steps.find((s) => s.actor.startsWith("Advice A"))?.verdict).toBe("skip");
  });

  it("falls through to the advice when the local handler does not fit", () => {
    const r = resolve(cfg({ local: "order", a: adv("catchall"), thrown: "IllegalStateException" }));
    expect(r.chosen?.bean).toContain("Advice A");
  });
});

describe("across beans the first advice with any match wins", () => {
  it("lets a higher-priority catch-all swallow a closer handler in a later advice", () => {
    const r = resolve(cfg({ a: adv("catchall", 1), b: adv("order", 2) }));
    expect(r.chosen).toMatchObject({ declared: "Exception", distance: 3 });
    expect(r.chosen?.bean).toContain("Advice A");
    expect(r.status).toBe(500);
    expect(r.shadowed[0]).toContain("Advice B");
  });

  it("flips when @Order flips", () => {
    const r = resolve(cfg({ a: adv("catchall", 2), b: adv("order", 1) }));
    expect(r.chosen?.bean).toContain("Advice B");
    expect(r.status).toBe(404);
  });

  it("puts an advice with no @Order last", () => {
    const r = resolve(cfg({ a: adv("catchall", "none"), b: adv("order", 2) }));
    expect(r.chosen?.bean).toContain("Advice B");
  });

  it("skips an advice that has no fitting handler and moves on", () => {
    const r = resolve(cfg({ a: adv("access", 1), b: adv("domain", 2) }));
    expect(r.chosen?.bean).toContain("Advice B");
    expect(r.steps.find((s) => s.actor.startsWith("Advice A"))?.verdict).toBe("miss");
  });
});

describe("causes", () => {
  it("matches the cause when nothing fits the wrapper", () => {
    const r = resolve(cfg({ a: adv("order"), wrapped: true }));
    expect(r.chosen).toMatchObject({ declared: "OrderNotFoundException", viaCause: true });
    expect(r.status).toBe(404);
  });

  it("never reaches the cause when the wrapper itself matches", () => {
    const r = resolve(cfg({ a: adv("catchall"), wrapped: true }));
    expect(r.chosen).toMatchObject({ declared: "Exception", matched: "RuntimeException", viaCause: false });
    const r2 = resolve(cfg({ a: adv("domain-catchall"), wrapped: true }));
    expect(r2.chosen?.declared).toBe("Exception");
    expect(r2.status).toBe(500);
  });

  it("tries local handlers for the wrapper before the cause reaches any advice", () => {
    const r = resolve(cfg({ local: "runtime", a: adv("order"), wrapped: true }));
    expect(r.chosen?.bean).toBe("OrderController (local)");
  });

  it("lets ResponseStatusExceptionResolver see through a wrapper, but DefaultHandlerExceptionResolver not", () => {
    expect(resolve(cfg({ thrown: "DuplicateOrderException", wrapped: true })).status).toBe(409);
    expect(resolve(cfg({ thrown: "MethodArgumentNotValidException", wrapped: true })).status).toBe(500);
    expect(resolve(cfg({ thrown: "MethodArgumentNotValidException" })).status).toBe(400);
  });
});

describe("a catch-all shadows the built-in resolvers, ResponseEntityExceptionHandler fixes it", () => {
  const spring = ["MethodArgumentNotValidException", "NoResourceFoundException", "ResponseStatusException"] as const;

  it("turns Spring's 400, 404 and ResponseStatusException into the catch-all's 500", () => {
    for (const thrown of spring) {
      const r = resolve(cfg({ a: adv("catchall"), thrown }));
      expect(r.status, thrown).toBe(500);
      expect(r.decidedBy).toContain("Advice A");
    }
  });

  it("keeps their own statuses once the advice extends ResponseEntityExceptionHandler", () => {
    expect(resolve(cfg({ a: adv("domain-catchall", 1, true), thrown: "MethodArgumentNotValidException" })).status).toBe(400);
    expect(resolve(cfg({ a: adv("domain-catchall", 1, true), thrown: "NoResourceFoundException" })).status).toBe(404);
    const rse = resolve(cfg({ a: adv("domain-catchall", 1, true), thrown: "ResponseStatusException" }));
    expect(rse.status).toBe(404);
    expect(rse.chosen).toMatchObject({ declared: "ErrorResponseException", inherited: true, distance: 1 });
    expect(rse.writer).toBe("handler");
  });

  it("does not cover AccessDeniedException, which still falls to the catch-all", () => {
    const r = resolve(cfg({ a: adv("domain-catchall", 1, true), thrown: "AccessDeniedException" }));
    expect(r.status).toBe(500);
  });

  it("answers with the built-in resolvers and /error when no advice matches", () => {
    const dup = resolve(cfg({ a: adv("domain"), thrown: "DuplicateOrderException" }));
    expect(dup).toMatchObject({ status: 409, decidedBy: "ResponseStatusExceptionResolver", writer: "error-page", body: "error-default" });
    expect(resolve(cfg({ thrown: "ResponseStatusException" }))).toMatchObject({ status: 404, writer: "error-page" });
    expect(resolve(cfg({ thrown: "NoResourceFoundException" })).decidedBy).toBe("DefaultHandlerExceptionResolver");
  });

  it("lets an advice handler beat @ResponseStatus on the exception class", () => {
    const r = resolve(cfg({ a: adv("runtime"), thrown: "DuplicateOrderException" }));
    expect(r.status).toBe(500);
    expect(r.writer).toBe("handler");
  });
});

describe("where each failure ends up", () => {
  it("answers 500 from /error when nothing handles an exception in the MVC call", () => {
    const r = resolve(cfg({ thrown: "IllegalStateException" }));
    expect(r).toMatchObject({ status: 500, writer: "error-page", decidedBy: "BasicErrorController (/error)", chosen: null });
  });

  it("never asks the resolver chain about a filter exception", () => {
    const r = resolve(cfg({ where: "filter", a: adv("catchall", 1, true) }));
    expect(r).toMatchObject({ status: 500, writer: "error-page" });
    expect(r.steps.some((s) => s.actor.startsWith("Advice"))).toBe(false);
  });

  it("answers a Security filter chain failure with the entry point or access-denied handler", () => {
    const denied = resolve(cfg({ where: "security-chain", thrown: "AccessDeniedException", a: adv("catchall") }));
    expect(denied).toMatchObject({ status: 403, writer: "security" });
    const auth = resolve(cfg({ where: "security-chain", thrown: "AuthenticationException", a: adv("catchall") }));
    expect(auth).toMatchObject({ status: 401, writer: "security" });
    expect(resolve(cfg({ where: "security-chain", thrown: "IllegalStateException" })).status).toBe(500);
  });

  it("surfaces @PreAuthorize as an AccessDeniedException the chain sees", () => {
    const bare = resolve(cfg({ where: "preauthorize", thrown: "IllegalStateException" }));
    expect(bare.effective).toBe("AccessDeniedException");
    expect(bare).toMatchObject({ status: 403, writer: "security" });
    const swallowed = resolve(cfg({ where: "preauthorize", a: adv("catchall") }));
    expect(swallowed).toMatchObject({ status: 500, writer: "handler" });
    const mapped = resolve(cfg({ where: "preauthorize", a: adv("domain-catchall"), b: adv("access", 2) }));
    expect(mapped.status).toBe(500); // A is first and its catch-all matches
    const fixed = resolve(cfg({ where: "preauthorize", a: adv("access", 1), b: adv("catchall", 2) }));
    expect(fixed).toMatchObject({ status: 403, writer: "handler" });
  });

  it("gives an unhandled AuthenticationException back to Security as a 401", () => {
    expect(resolve(cfg({ thrown: "AuthenticationException" })).status).toBe(401);
  });

  it("has no status and no body writer for @Async", () => {
    const r = resolve(cfg({ where: "async", a: adv("catchall") }));
    expect(r).toMatchObject({ status: null, writer: "nobody", body: "none" });
    expect(clientBody(r, { includeMessage: false })).toBeNull();
  });
});

describe("what the client sees", () => {
  it("returns a ProblemDetail with the message for a 4xx and a generic one for a 5xx", () => {
    const nf = clientBody(resolve(cfg({ a: adv("domain") })), { includeMessage: false });
    expect(nf?.contentType).toBe("application/problem+json");
    expect(nf?.json).toMatchObject({ status: 404, title: "Not Found", detail: "Order 42 not found", instance: "/orders/42", code: "ORDER_NOT_FOUND" });
    const leak = clientBody(resolve(cfg({ a: adv("catchall"), thrown: "IllegalStateException" })), { includeMessage: false });
    expect(leak?.json).toMatchObject({ status: 500, detail: "Internal server error" });
    expect(JSON.stringify(leak?.json)).not.toContain("SELECT");
  });

  it("hides the message in /error's body unless include-message is on", () => {
    const r = resolve(cfg({ thrown: "DuplicateOrderException" }));
    const hidden = clientBody(r, { includeMessage: false });
    expect(Object.keys(hidden!.json!)).toEqual(["timestamp", "status", "error", "path"]);
    expect(clientBody(r, { includeMessage: true })?.json).toMatchObject({ message: "Order 42 already exists" });
  });

  it("has no JSON body from the Security handlers", () => {
    expect(clientBody(resolve(cfg({ where: "security-chain", thrown: "AuthenticationException" })), { includeMessage: true })?.json).toBeNull();
  });
});

describe("totality", () => {
  it("resolves every combination without throwing and always explains itself", () => {
    for (const thrown of THROWN)
      for (const where of WHERES)
        for (const local of LOCALS)
          for (const profile of PROFILES)
            for (const wrapped of [false, true]) {
              const r = resolve(cfg({ thrown, where, local, wrapped, a: adv(profile, 1, true), b: adv("order", "none") }));
              expect(r.steps.length, `${thrown} ${where}`).toBeGreaterThan(0);
              expect(r.why.length).toBeGreaterThan(0);
            }
  });
});
