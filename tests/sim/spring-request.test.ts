import { describe, expect, it } from "vitest";
import { FAULTS, FAULT_INFO, HOOKS, resolveException, runRequest } from "@/lib/sim/spring-request";

describe("resolveException", () => {
  it("lets a matching @ExceptionHandler win, using the most specific type", () => {
    expect(resolveException("EntityNotFoundException", "specific")).toMatchObject({ kind: "advice", status: 404 });
    expect(resolveException("EntityNotFoundException", "catchall")).toMatchObject({ kind: "advice", status: 404, handler: "@ExceptionHandler(EntityNotFoundException)" });
  });

  it("falls to DefaultHandlerExceptionResolver for Spring's own exceptions when advice has no handler", () => {
    expect(resolveException("HttpMessageNotReadableException", "specific")).toMatchObject({ kind: "default", status: 400 });
    expect(resolveException("NoResourceFoundException", "none")).toMatchObject({ kind: "default", status: 404 });
  });

  it("makes a catch-all Exception handler swallow Spring's 400s, 404s and ResponseStatusException", () => {
    for (const e of ["HttpMessageNotReadableException", "NoResourceFoundException", "ResponseStatusException"] as const) {
      expect(resolveException(e, "catchall")).toMatchObject({ kind: "advice", status: 500 });
    }
  });

  it("uses ResponseStatusExceptionResolver before the default resolver, and leaves unknown exceptions unresolved", () => {
    expect(resolveException("ResponseStatusException", "specific")).toMatchObject({ kind: "status-exception", status: 403 });
    expect(resolveException("IllegalStateException", "specific")).toEqual({ kind: "unresolved" });
    expect(resolveException("DataIntegrityViolationException", "none")).toEqual({ kind: "unresolved" });
  });
});

describe("runRequest happy path", () => {
  const r = runRequest("none", "none");

  it("runs every hook in order and unwinds in reverse", () => {
    expect(r.status).toBe(200);
    expect(r.steps.map((s) => s.hook)).toEqual(["logIn", "security", "dispatch", "preA", "preB", "args", "controller", "service", "render", "post", "after", "logOut"]);
    expect(r.afterCompletionBy).toEqual(["B", "A"]);
    expect(r.postHandleRan).toBe(true);
    expect(r.transaction).toBe("committed");
  });

  it("marks only the resolver and error page as unused", () => {
    expect(r.hooks.resolver.status).toBe("skipped");
    expect(r.hooks.errorPage.status).toBe("skipped");
    expect(HOOKS.filter((h) => r.hooks[h].status === "skipped")).toEqual(["resolver", "errorPage"]);
  });
});

describe("failures in the filter layer never reach @ControllerAdvice", () => {
  it("answers 401 from the security chain, with MVC untouched but the filter's after-code still run", () => {
    const r = runRequest("bad-token", "catchall");
    expect(r.status).toBe(401);
    expect(r.reachedDispatcher).toBe(false);
    expect(r.adviceRan).toBe(false);
    expect(r.hooks.dispatch.status).toBe("skipped");
    expect(r.hooks.preA.status).toBe("skipped");
    expect(r.afterCompletionBy).toEqual([]);
    expect(r.filterAfterRan).toBe(true);
  });

  it("answers 403 for a wrong role the same way", () => {
    const r = runRequest("wrong-role", "specific");
    expect(r.status).toBe(403);
    expect(r.adviceRan).toBe(false);
  });

  it("sends an exception thrown in a filter to the container's /error page as 500, skipping the filter's after-code", () => {
    const r = runRequest("filter-bug", "catchall");
    expect(r.status).toBe(500);
    expect(r.adviceRan).toBe(false);
    expect(r.reachedDispatcher).toBe(false);
    expect(r.filterAfterRan).toBe(false);
    expect(r.hooks.errorPage.status).toBe("handled");
  });
});

describe("interceptor preHandle returning false", () => {
  const r = runRequest("interceptor-no", "catchall");

  it("stops the chain: no handler, no postHandle", () => {
    expect(r.hooks.preB.status).toBe("stopped");
    expect(r.hooks.args.status).toBe("skipped");
    expect(r.hooks.controller.status).toBe("skipped");
    expect(r.postHandleRan).toBe(false);
    expect(r.adviceRan).toBe(false);
  });

  it("runs afterCompletion only for interceptors that already returned true", () => {
    expect(r.afterCompletionBy).toEqual(["A"]);
  });
});

describe("exceptions thrown inside the handler", () => {
  it("handles a validation failure with the advice's handler, running afterCompletion with ex = null and skipping postHandle", () => {
    const r = runRequest("invalid-field", "specific");
    expect(r.status).toBe(400);
    expect(r.adviceRan).toBe(true);
    expect(r.postHandleRan).toBe(false);
    expect(r.afterCompletionBy).toEqual(["B", "A"]);
    expect(r.afterCompletionEx).toBeNull();
    expect(r.hooks.render.status).toBe("ok");
    expect(r.hooks.controller.status).toBe("skipped");
    expect(r.transaction).toBe("none");
  });

  it("answers a bad body with the default resolver's 400 via /error when no advice handles it", () => {
    const r = runRequest("bad-json", "specific");
    expect(r.status).toBe(400);
    expect(r.adviceRan).toBe(false);
    expect(r.hooks.errorPage.status).toBe("handled");
    expect(r.filterAfterRan).toBe(true);
  });

  it("turns a bad body into a 500 once a catch-all advice exists", () => {
    const r = runRequest("bad-json", "catchall");
    expect(r.status).toBe(500);
    expect(r.adviceRan).toBe(true);
    expect(r.caption).toContain("catch-all");
  });

  it("turns the controller's 403 ResponseStatusException into 500 under a catch-all, but keeps 403 without it", () => {
    expect(runRequest("status-exception", "specific").status).toBe(403);
    expect(runRequest("status-exception", "catchall").status).toBe(500);
  });

  it("rolls the transaction back when the service throws, and maps not-found with advice", () => {
    const r = runRequest("not-found", "specific");
    expect(r.transaction).toBe("rolled back");
    expect(r.status).toBe(404);
    expect(runRequest("not-found", "none").status).toBe(500);
  });

  it("gives an unhandled service bug a 500 from /error, afterCompletion carrying the exception, and no filter after-code", () => {
    const r = runRequest("service-bug", "specific");
    expect(r.status).toBe(500);
    expect(r.adviceRan).toBe(false);
    expect(r.afterCompletionBy).toEqual(["B", "A"]);
    expect(r.afterCompletionEx).toBe("IllegalStateException");
    expect(r.filterAfterRan).toBe(false);
  });

  it("answers a unique-key conflict with 409 only when the advice has a handler for it", () => {
    expect(runRequest("db-conflict", "specific").status).toBe(409);
    expect(runRequest("db-conflict", "none").status).toBe(500);
  });

  it("lets interceptors see an unmatched URL and answers 404, or 500 under a catch-all", () => {
    const r = runRequest("no-route", "none");
    expect(r.status).toBe(404);
    expect(r.hooks.preB.status).toBe("ok");
    expect(r.afterCompletionBy).toEqual(["B", "A"]);
    expect(runRequest("no-route", "catchall").status).toBe(500);
  });
});

describe("every fault", () => {
  it("produces a status, a status for every hook and a caption under every advice mode", () => {
    for (const f of FAULTS) {
      expect(FAULT_INFO[f].summary.length).toBeGreaterThan(0);
      for (const a of ["none", "specific", "catchall"] as const) {
        const r = runRequest(f, a);
        expect(r.status).toBeGreaterThanOrEqual(200);
        expect(r.caption.length).toBeGreaterThan(0);
        for (const h of HOOKS) expect(r.hooks[h]).toBeDefined();
      }
    }
  });
});
