/**
 * How Spring picks who answers an exception. A thrown exception is offered, in order, to the local
 * @ExceptionHandler methods of the controller, then to each @ControllerAdvice bean sorted by @Order,
 * and only if none of those has a handler to ResponseStatusExceptionResolver and
 * DefaultHandlerExceptionResolver. Inside one bean the closest type in the class hierarchy wins;
 * across beans the first bean with any match wins; a cause is tried only when nothing matched the
 * thrown exception itself. Exceptions thrown outside the MVC call (filters, the Security chain,
 * @Async) never reach the chain at all. Pure and deterministic; the request path as a whole is
 * modelled in lib/sim/spring-request.ts.
 */

export type ThrownName =
  | "OrderNotFoundException"
  | "ClientFaultException"
  | "IllegalStateException"
  | "MethodArgumentNotValidException"
  | "NoResourceFoundException"
  | "ResponseStatusException"
  | "DuplicateOrderException"
  | "AccessDeniedException"
  | "AuthenticationException";

export const THROWN: readonly ThrownName[] = [
  "OrderNotFoundException",
  "ClientFaultException",
  "IllegalStateException",
  "MethodArgumentNotValidException",
  "NoResourceFoundException",
  "ResponseStatusException",
  "DuplicateOrderException",
  "AccessDeniedException",
  "AuthenticationException",
];

/** Superclass chain of each exception, itself first. Distance between two types is the index gap. */
export const HIERARCHY: Record<ThrownName | "RuntimeException", readonly string[]> = {
  OrderNotFoundException: ["OrderNotFoundException", "ClientFaultException", "RuntimeException", "Exception", "Throwable"],
  ClientFaultException: ["ClientFaultException", "RuntimeException", "Exception", "Throwable"],
  IllegalStateException: ["IllegalStateException", "RuntimeException", "Exception", "Throwable"],
  MethodArgumentNotValidException: ["MethodArgumentNotValidException", "BindException", "Exception", "Throwable"],
  NoResourceFoundException: ["NoResourceFoundException", "ServletException", "Exception", "Throwable"],
  ResponseStatusException: ["ResponseStatusException", "ErrorResponseException", "NestedRuntimeException", "RuntimeException", "Exception", "Throwable"],
  DuplicateOrderException: ["DuplicateOrderException", "RuntimeException", "Exception", "Throwable"],
  AccessDeniedException: ["AccessDeniedException", "RuntimeException", "Exception", "Throwable"],
  AuthenticationException: ["AuthenticationException", "RuntimeException", "Exception", "Throwable"],
  RuntimeException: ["RuntimeException", "Exception", "Throwable"],
};

/** What the exception carries about itself: its own status, if any, and the message its constructor got. */
export const THROWN_INFO: Record<ThrownName, { ownStatus: number | null; message: string; note: string }> = {
  OrderNotFoundException: { ownStatus: null, message: "Order 42 not found", note: "Your domain exception, written for the client." },
  ClientFaultException: { ownStatus: null, message: "Coupon SPRING10 has expired", note: "Your base class for caller mistakes." },
  IllegalStateException: { ownStatus: null, message: "No price row for order 42 (SELECT * FROM prices)", note: "A bug; its message mentions SQL." },
  MethodArgumentNotValidException: { ownStatus: 400, message: "Invalid request content.", note: "A failed @Valid @RequestBody." },
  NoResourceFoundException: { ownStatus: 404, message: "No static resource orders/42/inovice.", note: "No controller for the URL (Boot 3.2+)." },
  ResponseStatusException: { ownStatus: 404, message: "Order not found", note: "Thrown inline: ResponseStatusException(NOT_FOUND)." },
  DuplicateOrderException: { ownStatus: 409, message: "Order 42 already exists", note: "Class annotated @ResponseStatus(CONFLICT)." },
  AccessDeniedException: { ownStatus: null, message: "Access Denied", note: "Spring Security: wrong role or @PreAuthorize." },
  AuthenticationException: { ownStatus: null, message: "Full authentication is required", note: "Spring Security: not logged in." },
};

export type Where = "controller" | "preauthorize" | "filter" | "security-chain" | "async";
export const WHERES: readonly Where[] = ["controller", "preauthorize", "filter", "security-chain", "async"];

export type LocalHandler = "none" | "order" | "runtime";
export const LOCALS: readonly LocalHandler[] = ["none", "order", "runtime"];
const LOCAL_TYPES: Record<LocalHandler, string[]> = { none: [], order: ["OrderNotFoundException"], runtime: ["RuntimeException"] };
const LOCAL_STATUS: Record<LocalHandler, number> = { none: 0, order: 404, runtime: 500 };

export type AdviceProfile = "off" | "order" | "domain" | "runtime" | "catchall" | "domain-catchall" | "access";
export const PROFILES: readonly AdviceProfile[] = ["off", "order", "domain", "runtime", "catchall", "domain-catchall", "access"];
/** The @ExceptionHandler types each profile declares. */
export const PROFILE_TYPES: Record<AdviceProfile, string[]> = {
  off: [],
  order: ["OrderNotFoundException"],
  domain: ["ClientFaultException"],
  runtime: ["RuntimeException"],
  catchall: ["Exception"],
  "domain-catchall": ["ClientFaultException", "Exception"],
  access: ["AccessDeniedException"],
};
/** What ResponseEntityExceptionHandler adds (a representative subset of its dozens of types). */
export const REH_TYPES = ["MethodArgumentNotValidException", "NoResourceFoundException", "ErrorResponseException"] as const;

/** @Order(1), @Order(2), or no @Order at all (Ordered.LOWEST_PRECEDENCE). */
export type AdviceOrder = 1 | 2 | "none";
export type Advice = { profile: AdviceProfile; reh: boolean; order: AdviceOrder };
export type Config = {
  local: LocalHandler;
  a: Advice;
  b: Advice;
  thrown: ThrownName;
  /** The thrown exception arrives as the cause of a RuntimeException wrapper. */
  wrapped: boolean;
  where: Where;
};

export function initialConfig(): Config {
  return {
    local: "none",
    a: { profile: "domain-catchall", reh: true, order: 1 },
    b: { profile: "off", reh: false, order: 2 },
    thrown: "OrderNotFoundException",
    wrapped: false,
    where: "controller",
  };
}

export type Writer = "handler" | "error-page" | "security" | "nobody";
export type Verdict = "asked" | "match" | "miss" | "skip" | "end";
export type Candidate = { declared: string; distance: number; inherited: boolean; winner: boolean };
export type Step = {
  actor: string;
  verdict: Verdict;
  text: string;
  /** Handler types of this bean that fit the exception being tried, with their class distance. */
  candidates: Candidate[];
};

export type Chosen = {
  bean: string;
  declared: string;
  /** The exception actually matched: the thrown one, or one of its causes. */
  matched: string;
  viaCause: boolean;
  distance: number;
  inherited: boolean;
};

export type Outcome = {
  /** @PreAuthorize can only throw AccessDeniedException, whatever the picker says. */
  effective: ThrownName;
  steps: Step[];
  status: number | null;
  /** Which component set the status. */
  decidedBy: string;
  writer: Writer;
  body: "problem-detail" | "error-default" | "security" | "none";
  chosen: Chosen | null;
  /** Why this handler (or none) won. */
  why: string;
  /** Beans that also had a handler for this exception but were never asked, or lost on distance. */
  shadowed: string[];
};

type Bean = { name: string; kind: "local" | "advice"; types: { declared: string; inherited: boolean }[]; order: number; status: (declared: string, matched: string) => number };

/** Types of ThrownName that the HTTP world treats specially. */
const isSecurity = (n: string) => n === "AccessDeniedException" || n === "AuthenticationException";

function adviceStatus(declared: string, matched: string, inherited: boolean): number {
  if (inherited) {
    if (declared === "MethodArgumentNotValidException") return 400;
    if (declared === "NoResourceFoundException") return 404;
    return THROWN_INFO[matched as ThrownName]?.ownStatus ?? 500;
  }
  if (declared === "AccessDeniedException") return 403;
  if (declared === "ClientFaultException") return matched === "OrderNotFoundException" ? 404 : 400;
  if (declared === "OrderNotFoundException") return 404;
  return 500;
}

function beans(cfg: Config): Bean[] {
  const out: Bean[] = [];
  if (cfg.local !== "none") {
    out.push({
      name: "OrderController (local)",
      kind: "local",
      types: LOCAL_TYPES[cfg.local].map((declared) => ({ declared, inherited: false })),
      order: -1,
      status: () => LOCAL_STATUS[cfg.local],
    });
  }
  const advices: { label: string; adv: Advice; seq: number }[] = [
    { label: "Advice A", adv: cfg.a, seq: 0 },
    { label: "Advice B", adv: cfg.b, seq: 1 },
  ];
  advices
    .filter(({ adv }) => adv.profile !== "off")
    .map(({ label, adv, seq }) => ({ label, adv, seq, rank: adv.order === "none" ? Number.MAX_SAFE_INTEGER : adv.order }))
    .sort((x, y) => x.rank - y.rank || x.seq - y.seq)
    .forEach(({ label, adv, rank }) => {
      const types = PROFILE_TYPES[adv.profile].map((declared) => ({ declared, inherited: false }));
      if (adv.reh) types.push(...REH_TYPES.map((declared) => ({ declared, inherited: true })));
      out.push({
        name: `${label} (${adv.order === "none" ? "no @Order" : `@Order(${rank})`})`,
        kind: "advice",
        types,
        order: rank,
        status: (declared, matched) => adviceStatus(declared, matched, types.find((t) => t.declared === declared)?.inherited ?? false),
      });
    });
  return out;
}

/** The handler types of `bean` that accept an exception with this class chain, nearest first. */
function candidatesFor(bean: Bean, chain: readonly string[]): Candidate[] {
  return bean.types
    .map((t) => ({ declared: t.declared, distance: chain.indexOf(t.declared), inherited: t.inherited }))
    .filter((c) => c.distance >= 0)
    .sort((x, y) => x.distance - y.distance)
    .map((c, i) => ({ ...c, winner: i === 0 }));
}

function chainOf(name: string): readonly string[] {
  return HIERARCHY[name as keyof typeof HIERARCHY] ?? [name, "Exception", "Throwable"];
}

/** The exceptions Spring tries in turn: the thrown one, then its cause. */
function exceptionsTried(cfg: Config, effective: ThrownName): string[] {
  return cfg.wrapped ? ["RuntimeException (wrapper)", effective] : [effective];
}
const classOf = (label: string) => (label.startsWith("RuntimeException") ? "RuntimeException" : label);

function unresolvedEnding(tried: string[], steps: Step[]): Pick<Outcome, "status" | "decidedBy" | "writer" | "body" | "why"> {
  const classes = tried.map(classOf);
  const sec = classes.find(isSecurity);
  if (sec) {
    const denied = sec === "AccessDeniedException";
    steps.push({
      actor: "ExceptionTranslationFilter",
      verdict: "match",
      text: `DispatcherServlet rethrows; the Security filter catches the ${sec} on its way out and calls the ${denied ? "AccessDeniedHandler" : "AuthenticationEntryPoint"}.`,
      candidates: [],
    });
    return {
      status: denied ? 403 : 401,
      decidedBy: denied ? "AccessDeniedHandler" : "AuthenticationEntryPoint",
      writer: "security",
      body: "security",
      why: `No resolver handled it, so it propagated back out to Spring Security, which turns a ${sec} into a ${denied ? "403" : "401"}.`,
    };
  }
  steps.push({
    actor: "Tomcat /error",
    verdict: "end",
    text: "Nobody handled it. DispatcherServlet rethrows, the container forwards to /error, and BasicErrorController writes a 500.",
    candidates: [],
  });
  return {
    status: 500,
    decidedBy: "BasicErrorController (/error)",
    writer: "error-page",
    body: "error-default",
    why: "No resolver in the chain accepted it, so the container's /error page answers 500.",
  };
}

export function resolve(cfg: Config): Outcome {
  const effective: ThrownName = cfg.where === "preauthorize" ? "AccessDeniedException" : cfg.thrown;
  const tried = exceptionsTried(cfg, effective);
  const steps: Step[] = [];
  const base = { effective, chosen: null, shadowed: [] as string[] };

  if (cfg.where === "async") {
    steps.push({
      actor: "@Async thread",
      verdict: "end",
      text: "The method runs on a pool thread after the request thread has moved on. There is no request here for a resolver to answer.",
      candidates: [],
    });
    steps.push({
      actor: "AsyncUncaughtExceptionHandler",
      verdict: "match",
      text: "A void @Async method's exception goes to this handler (default: log it). A CompletableFuture carries it to whoever joins the future.",
      candidates: [],
    });
    return { ...base, steps, status: null, decidedBy: "AsyncUncaughtExceptionHandler", writer: "nobody", body: "none", why: "Different thread, no request: the caller already got its response." };
  }

  if (cfg.where === "filter" || cfg.where === "security-chain") {
    const inSecurity = cfg.where === "security-chain";
    steps.push({
      actor: inSecurity ? "Spring Security filter chain" : "Servlet filter",
      verdict: "asked",
      text: `${effective} is thrown before DispatcherServlet is reached, so the resolver chain and every @ControllerAdvice are never consulted.`,
      candidates: [],
    });
    if (inSecurity && isSecurity(effective)) {
      const denied = effective === "AccessDeniedException";
      steps.push({
        actor: "ExceptionTranslationFilter",
        verdict: "match",
        text: `Catches the ${effective} and calls the ${denied ? "AccessDeniedHandler" : "AuthenticationEntryPoint"}.`,
        candidates: [],
      });
      return {
        ...base,
        steps,
        status: denied ? 403 : 401,
        decidedBy: denied ? "AccessDeniedHandler" : "AuthenticationEntryPoint",
        writer: "security",
        body: "security",
        why: "The Security filter chain translates its own exceptions; your @ExceptionHandler never sees them.",
      };
    }
    steps.push({
      actor: "Tomcat /error",
      verdict: "end",
      text: "The exception escapes the filter chain; the container forwards to /error and BasicErrorController writes a 500. (A plain filter that sits after the Security chain would still get a 401 or 403 for a security exception, because ExceptionTranslationFilter wraps it; this model assumes it runs outside.)",
      candidates: [],
    });
    return {
      ...base,
      steps,
      status: 500,
      decidedBy: "BasicErrorController (/error)",
      writer: "error-page",
      body: "error-default",
      why: "Filters run outside DispatcherServlet: no resolver, no advice. To use your advice, call the HandlerExceptionResolver bean from the filter.",
    };
  }

  // Inside the MVC call: the controller, a service it calls, or a @PreAuthorize check on either.
  steps.push({
    actor: "DispatcherServlet",
    verdict: "asked",
    text: `Catches ${tried.join(" wrapping ")} and offers it to its HandlerExceptionResolvers in order.`,
    candidates: [],
  });
  steps.push({ actor: "DefaultErrorAttributes", verdict: "skip", text: "Only records the exception on the request so /error can describe it. Handles nothing.", candidates: [] });

  const ordered = beans(cfg);
  let chosen: Chosen | null = null;
  const shadowed: string[] = [];
  const resolverSteps: Step[] = [];

  for (let round = 0; round < tried.length && !chosen; round++) {
    const label = tried[round];
    const cls = classOf(label);
    const chain = chainOf(cls);
    const viaCause = round > 0;
    if (viaCause) {
      resolverSteps.push({
        actor: "Cause chain",
        verdict: "asked",
        text: `Nothing matched ${classOf(tried[0])} itself, so Spring tries its cause: ${cls}.`,
        candidates: [],
      });
    }
    if (ordered.length === 0) {
      resolverSteps.push({ actor: "ExceptionHandlerExceptionResolver", verdict: "miss", text: "No @ExceptionHandler methods exist in this app.", candidates: [] });
    }
    for (const bean of ordered) {
      if (chosen) {
        const later = candidatesFor(bean, chain);
        resolverSteps.push({
          actor: bean.name,
          verdict: "skip",
          text: later.length
            ? `Never asked: an earlier bean already handled it. It had ${later.map((c) => `${c.declared} (distance ${c.distance})`).join(", ")}, which would have fit.`
            : "Never asked: an earlier bean already handled it.",
          candidates: later.map((c) => ({ ...c, winner: false })),
        });
        if (later.length) shadowed.push(`${bean.name} has a handler for ${later[0].declared} (distance ${later[0].distance}) but is never asked`);
        continue;
      }
      const cands = candidatesFor(bean, chain);
      if (cands.length === 0) {
        resolverSteps.push({
          actor: bean.name,
          verdict: "miss",
          text: bean.types.length ? `None of its handlers (${bean.types.map((t) => t.declared).join(", ")}) fits ${cls}.` : "Declares no handlers.",
          candidates: [],
        });
        continue;
      }
      const win = cands[0];
      chosen = { bean: bean.name, declared: win.declared, matched: cls, viaCause, distance: win.distance, inherited: win.inherited };
      resolverSteps.push({
        actor: bean.name,
        verdict: "match",
        text:
          cands.length > 1
            ? `${cands.length} handlers fit ${cls}. The closest type wins: ${win.declared} at distance ${win.distance}, over ${cands
                .slice(1)
                .map((c) => `${c.declared} (${c.distance})`)
                .join(", ")}.`
            : `${win.declared} fits ${cls} at distance ${win.distance}${win.inherited ? ", inherited from ResponseEntityExceptionHandler" : ""}.`,
        candidates: cands,
      });
    }
  }
  steps.push(...resolverSteps);
  if (!chosen) {
    steps.push({
      actor: "ExceptionHandlerExceptionResolver",
      verdict: "miss",
      text: `Resolver 1 finds no @ExceptionHandler for ${tried.map(classOf).join(" or ")}${ordered.length ? " in any bean" : ""}. Resolvers 2 and 3 get their turn.`,
      candidates: [],
    });
  }

  if (chosen) {
    const bean = ordered.find((b) => b.name === chosen!.bean)!;
    const status = bean.status(chosen.declared, chosen.matched);
    const local = bean.kind === "local";
    const whyParts: string[] = [];
    if (local) whyParts.push("The controller's own handlers are asked before any advice.");
    else if (ordered.filter((b) => b.kind === "advice").length > 1)
      whyParts.push("It is the first advice (by @Order) with any matching handler: the first bean with any match wins, not the most specific one.");
    if (chosen.viaCause) whyParts.push(`Nothing fit the thrown RuntimeException, so Spring matched its cause ${chosen.matched}.`);
    else if (tried.length > 1) whyParts.push("The wrapper itself matched, so its cause was never consulted.");
    whyParts.push(`Handler ${chosen.declared} (distance ${chosen.distance} up from ${chosen.matched}) sets ${status}.`);
    steps.push({ actor: "Response", verdict: "end", text: `${status} written by ${chosen.bean}.`, candidates: [] });
    return {
      effective,
      steps,
      status,
      decidedBy: chosen.bean,
      writer: "handler",
      body: "problem-detail",
      chosen,
      why: whyParts.join(" "),
      shadowed,
    };
  }

  // Resolver 2: ResponseStatusExceptionResolver (also looks at the cause); resolver 3 looks at the thrown exception only.
  const rs = tried.map(classOf).find((c) => c === "ResponseStatusException" || c === "DuplicateOrderException");
  if (rs) {
    const status = THROWN_INFO[rs as ThrownName].ownStatus!;
    steps.push({
      actor: "ResponseStatusExceptionResolver",
      verdict: "match",
      text: `${rs} carries status ${status}: calls response.sendError(${status}); the body is then written by /error.`,
      candidates: [],
    });
    steps.push({ actor: "Tomcat /error", verdict: "end", text: `BasicErrorController writes the default error body for ${status}; the exception's message is hidden by default.`, candidates: [] });
    return {
      ...base,
      steps,
      chosen: null,
      shadowed,
      status,
      decidedBy: "ResponseStatusExceptionResolver",
      writer: "error-page",
      body: "error-default",
      why: rs === "DuplicateOrderException" ? "No @ExceptionHandler matched, so the @ResponseStatus annotation on the class fixes the status; the body is /error's." : "No @ExceptionHandler matched, so ResponseStatusExceptionResolver uses the exception's own status; the body is /error's.",
    };
  }
  steps.push({ actor: "ResponseStatusExceptionResolver", verdict: "miss", text: "Neither a ResponseStatusException nor a @ResponseStatus class.", candidates: [] });

  const spring = classOf(tried[0]);
  if (spring === "MethodArgumentNotValidException" || spring === "NoResourceFoundException") {
    const status = THROWN_INFO[spring].ownStatus!;
    steps.push({
      actor: "DefaultHandlerExceptionResolver",
      verdict: "match",
      text: `${spring} is one of Spring MVC's own exceptions: sendError(${status}); the body is written by /error.`,
      candidates: [],
    });
    steps.push({ actor: "Tomcat /error", verdict: "end", text: `BasicErrorController writes the default body for ${status}.`, candidates: [] });
    return {
      ...base,
      steps,
      chosen: null,
      shadowed,
      status,
      decidedBy: "DefaultHandlerExceptionResolver",
      writer: "error-page",
      body: "error-default",
      why: "No @ExceptionHandler matched, so Spring's built-in mapping applies. It only calls sendError, so the body is /error's.",
    };
  }
  steps.push({ actor: "DefaultHandlerExceptionResolver", verdict: "miss", text: "Not one of Spring MVC's own exceptions (it does not look at causes).", candidates: [] });

  const end = unresolvedEnding(tried, steps);
  return { ...base, steps, chosen: null, shadowed, ...end };
}

const REASON: Record<number, string> = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 500: "Internal Server Error" };
export const reasonPhrase = (status: number) => REASON[status] ?? "Error";

export type ClientBody = { status: number; contentType: string; json: Record<string, unknown> | null; note: string };

/** What the client receives for this outcome. `includeMessage` mirrors server.error.include-message=always. */
export function clientBody(outcome: Outcome, opts: { includeMessage: boolean; path?: string }): ClientBody | null {
  const path = opts.path ?? "/orders/42";
  if (outcome.status === null) return null;
  const status = outcome.status;
  const message = THROWN_INFO[outcome.effective].message;
  if (outcome.body === "problem-detail") {
    const c = outcome.chosen!;
    const clientSafe = status < 500;
    const json: Record<string, unknown> = {
      type: "about:blank",
      title: reasonPhrase(status),
      status,
      detail: clientSafe ? message : "Internal server error",
      instance: path,
    };
    const ownCode = !c.inherited && !c.bean.includes("local");
    if (ownCode) json.code = status === 404 ? "ORDER_NOT_FOUND" : status === 403 ? "FORBIDDEN" : status >= 500 ? "INTERNAL_SERVER_ERROR" : "CLIENT_FAULT";
    return {
      status,
      contentType: "application/problem+json",
      json,
      note: clientSafe ? "Your handler wrote it. A 4xx may show the message because it was written for the user." : "Your handler wrote it. A 5xx never echoes the exception's message.",
    };
  }
  if (outcome.body === "error-default") {
    const json: Record<string, unknown> = { timestamp: "2026-01-15T10:30:00.000+00:00", status, error: reasonPhrase(status), path };
    if (opts.includeMessage) json.message = message;
    return {
      status,
      contentType: "application/json",
      json,
      note: opts.includeMessage
        ? "BasicErrorController wrote it, and server.error.include-message=always leaks the message."
        : "BasicErrorController wrote it. The message, binding errors and stack trace are left out by default.",
    };
  }
  return {
    status,
    contentType: "(none)",
    json: null,
    note: status === 401 ? "Your AuthenticationEntryPoint writes it: status plus a WWW-Authenticate header, usually no JSON body." : "Your AccessDeniedHandler writes it: usually just the 403 status, no JSON body.",
  };
}
