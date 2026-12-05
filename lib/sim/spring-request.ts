/**
 * A request travelling through a Spring Boot web app: servlet filters (with the Spring Security
 * chain), DispatcherServlet and HandlerMapping, two interceptors, argument resolution, the
 * controller, a @Transactional service, and back out through the message converters. The reader
 * injects a failure at one layer; this model works out which hooks run, who turns the exception
 * into a response, and what the status is. Pure and deterministic.
 */

export type Fault =
  | "none"
  | "bad-token"
  | "wrong-role"
  | "filter-bug"
  | "no-route"
  | "interceptor-no"
  | "bad-json"
  | "invalid-field"
  | "status-exception"
  | "not-found"
  | "service-bug"
  | "db-conflict";

export const FAULTS: readonly Fault[] = [
  "none",
  "bad-token",
  "wrong-role",
  "filter-bug",
  "no-route",
  "interceptor-no",
  "bad-json",
  "invalid-field",
  "status-exception",
  "not-found",
  "service-bug",
  "db-conflict",
];

/** What the application's @ControllerAdvice offers. */
export type AdviceMode = "none" | "specific" | "catchall";
export const ADVICE_MODES: readonly AdviceMode[] = ["none", "specific", "catchall"];

export type ExceptionName =
  | "NoResourceFoundException"
  | "HttpMessageNotReadableException"
  | "MethodArgumentNotValidException"
  | "ResponseStatusException"
  | "EntityNotFoundException"
  | "IllegalStateException"
  | "DataIntegrityViolationException";

/** Which hook a fault originates in, and the exception it throws (where it throws one). */
export type FaultInfo = { hook: HookId; exception: ExceptionName | null; summary: string };

export const FAULT_INFO: Record<Fault, FaultInfo> = {
  none: { hook: "controller", exception: null, summary: "Nothing goes wrong." },
  "bad-token": { hook: "security", exception: null, summary: "The bearer token is missing or invalid." },
  "wrong-role": { hook: "security", exception: null, summary: "The token is valid, but the user's role may not call this URL." },
  "filter-bug": { hook: "logIn", exception: null, summary: "The logging filter throws a NullPointerException before calling the chain." },
  "no-route": { hook: "controller", exception: "NoResourceFoundException", summary: "No controller matches the URL, so the static-resource fallback answers." },
  "interceptor-no": { hook: "preB", exception: null, summary: "Interceptor B's preHandle returns false (say, a missing tenant header)." },
  "bad-json": { hook: "args", exception: "HttpMessageNotReadableException", summary: "The request body is not valid JSON." },
  "invalid-field": { hook: "args", exception: "MethodArgumentNotValidException", summary: "The body parses, but a @Valid constraint fails." },
  "status-exception": { hook: "controller", exception: "ResponseStatusException", summary: "The controller throws ResponseStatusException(403) for an order that is not the caller's." },
  "not-found": { hook: "service", exception: "EntityNotFoundException", summary: "The service finds no such order and throws EntityNotFoundException." },
  "service-bug": { hook: "service", exception: "IllegalStateException", summary: "The service hits a bug and throws IllegalStateException." },
  "db-conflict": { hook: "service", exception: "DataIntegrityViolationException", summary: "The database rejects the insert for a unique-key conflict." },
};

export type HookId =
  | "logIn"
  | "security"
  | "dispatch"
  | "preA"
  | "preB"
  | "args"
  | "controller"
  | "service"
  | "resolver"
  | "render"
  | "post"
  | "after"
  | "logOut"
  | "errorPage";

/** The rows of the pipeline, in the order they first appear on a request's journey. */
export const HOOKS: readonly HookId[] = [
  "logIn",
  "security",
  "dispatch",
  "preA",
  "preB",
  "args",
  "controller",
  "service",
  "resolver",
  "render",
  "post",
  "after",
  "logOut",
  "errorPage",
];

export const HOOK_LABELS: Record<HookId, string> = {
  logIn: "Logging filter, before chain",
  security: "Spring Security filters",
  dispatch: "DispatcherServlet + HandlerMapping",
  preA: "Interceptor A preHandle",
  preB: "Interceptor B preHandle",
  args: "Read body, @Valid",
  controller: "Controller method",
  service: "@Transactional service + DB",
  resolver: "Exception resolvers",
  render: "Converter + ResponseBodyAdvice",
  post: "postHandle (B then A)",
  after: "afterCompletion (B then A)",
  logOut: "Logging filter, after chain",
  errorPage: "Container /error page",
};

export type StepOutcome = "ok" | "failed" | "stopped" | "handled";
export type Step = { hook: HookId; outcome: StepOutcome; text: string };

export type HookStatus = "pending" | "ok" | "failed" | "stopped" | "handled" | "skipped";

export type Resolution =
  | { kind: "advice"; handler: string; status: number }
  | { kind: "status-exception"; resolver: "ResponseStatusExceptionResolver"; status: number }
  | { kind: "default"; resolver: "DefaultHandlerExceptionResolver"; status: number }
  | { kind: "unresolved" };

type AdviceHandler = { type: ExceptionName | "Exception"; status: number };

/** The @ExceptionHandler methods each advice mode contributes. */
export const ADVICE_HANDLERS: Record<AdviceMode, readonly AdviceHandler[]> = {
  none: [],
  specific: [
    { type: "EntityNotFoundException", status: 404 },
    { type: "MethodArgumentNotValidException", status: 400 },
    { type: "DataIntegrityViolationException", status: 409 },
  ],
  catchall: [
    { type: "EntityNotFoundException", status: 404 },
    { type: "MethodArgumentNotValidException", status: 400 },
    { type: "DataIntegrityViolationException", status: 409 },
    { type: "Exception", status: 500 },
  ],
};

/** What DefaultHandlerExceptionResolver does with Spring's own exceptions. */
const DEFAULT_RESOLVER_STATUS: Partial<Record<ExceptionName, number>> = {
  NoResourceFoundException: 404,
  HttpMessageNotReadableException: 400,
  MethodArgumentNotValidException: 400,
};

/**
 * DispatcherServlet's ordered chain: ExceptionHandlerExceptionResolver (an @ExceptionHandler whose
 * type matches; the most specific wins, and `Exception` matches everything), then
 * ResponseStatusExceptionResolver, then DefaultHandlerExceptionResolver, else nobody.
 */
export function resolveException(exception: ExceptionName, advice: AdviceMode): Resolution {
  const handlers = ADVICE_HANDLERS[advice];
  const exact = handlers.find((h) => h.type === exception);
  if (exact) return { kind: "advice", handler: `@ExceptionHandler(${exact.type})`, status: exact.status };
  const catchAll = handlers.find((h) => h.type === "Exception");
  if (catchAll) return { kind: "advice", handler: "@ExceptionHandler(Exception)", status: catchAll.status };
  if (exception === "ResponseStatusException") return { kind: "status-exception", resolver: "ResponseStatusExceptionResolver", status: 403 };
  const status = DEFAULT_RESOLVER_STATUS[exception];
  if (status !== undefined) return { kind: "default", resolver: "DefaultHandlerExceptionResolver", status };
  return { kind: "unresolved" };
}

export type RequestRun = {
  steps: Step[];
  /** Final status of each hook once the request is over. */
  hooks: Record<HookId, { status: Exclude<HookStatus, "pending">; text: string }>;
  status: number;
  /** Who produced the response the client sees. */
  respondedBy: string;
  /** Did an @ExceptionHandler in @ControllerAdvice run? */
  adviceRan: boolean;
  /** Did the exception reach DispatcherServlet's resolvers at all? */
  reachedDispatcher: boolean;
  postHandleRan: boolean;
  /** Interceptors whose afterCompletion ran, in the order they ran. */
  afterCompletionBy: ("A" | "B")[];
  /** What afterCompletion's `ex` argument held, when it ran. */
  afterCompletionEx: string | null;
  /** Did the filter's code after chain.doFilter run? */
  filterAfterRan: boolean;
  transaction: "none" | "committed" | "rolled back";
  caption: string;
};

/** Runs one request through the pipeline with `fault` injected, and `advice` registered. */
export function runRequest(fault: Fault, advice: AdviceMode): RequestRun {
  const steps: Step[] = [];
  const push = (hook: HookId, outcome: StepOutcome, text: string) => steps.push({ hook, outcome, text });
  const info = FAULT_INFO[fault];

  let status = 200;
  let respondedBy = "the controller's return value, through the message converter";
  let adviceRan = false;
  let reachedDispatcher = true;
  let postHandleRan = false;
  let afterBy: ("A" | "B")[] = [];
  let afterEx: string | null = null;
  let filterAfterRan = true;
  let transaction: RequestRun["transaction"] = "none";
  let errorPage = false;
  let caption = "";

  const finishAfter = (by: ("A" | "B")[], ex: string | null) => {
    afterBy = by;
    afterEx = ex;
    const text = by.length === 0 ? "No interceptor had passed preHandle." : `${by.join(" then ")} ran${ex ? `, ex = ${ex}` : ", ex = null"}.`;
    push("after", "ok", `afterCompletion: ${text}`);
  };

  // 1. The logging filter, ahead of the security chain.
  if (fault === "filter-bug") {
    push("logIn", "failed", "NullPointerException thrown before chain.doFilter().");
    reachedDispatcher = false;
    filterAfterRan = false;
    status = 500;
    respondedBy = "Tomcat's /error page (Spring Boot's BasicErrorController)";
    errorPage = true;
    caption =
      "The exception left the filter chain without ever reaching DispatcherServlet, so no @ControllerAdvice could see it. Tomcat caught it and forwarded to /error, which renders a generic 500.";
    return finish();
  }
  push("logIn", "ok", "Logs the incoming request, calls chain.doFilter().");

  // 2. Spring Security: a filter, so a failure here never reaches MVC.
  if (fault === "bad-token" || fault === "wrong-role") {
    const unauth = fault === "bad-token";
    status = unauth ? 401 : 403;
    push(
      "security",
      "failed",
      unauth ? "AuthenticationException caught by ExceptionTranslationFilter." : "AccessDeniedException caught by ExceptionTranslationFilter.",
    );
    respondedBy = unauth ? "the AuthenticationEntryPoint, inside the security filters" : "the AccessDeniedHandler, inside the security filters";
    reachedDispatcher = false;
    push("logOut", "ok", `chain.doFilter() returned normally; the response is already ${status}.`);
    caption = `${unauth ? "401" : "403"} was written by the security filter chain. DispatcherServlet, the interceptors and every @ControllerAdvice never ran; to change this response you customise the ${unauth ? "AuthenticationEntryPoint" : "AccessDeniedHandler"}, not an @ExceptionHandler.`;
    return finish();
  }
  push("security", "ok", "Token valid, role allowed.");

  // 3. Dispatch and interceptors.
  if (fault === "no-route") push("dispatch", "ok", "No @RequestMapping matches: the static-resource handler is chosen as the fallback.");
  else push("dispatch", "ok", "RequestMappingHandlerMapping picks OrderController.placeOrder.");
  push("preA", "ok", "Interceptor A.preHandle returns true.");

  if (fault === "interceptor-no") {
    push("preB", "stopped", "Interceptor B.preHandle returns false after writing a 403 itself.");
    status = 403;
    respondedBy = "interceptor B, which wrote the response in preHandle";
    reachedDispatcher = true;
    finishAfter(["A"], null);
    push("logOut", "ok", "chain.doFilter() returned normally.");
    caption =
      "preHandle returning false ends the chain: no argument resolution, no controller, no postHandle. afterCompletion runs only for A, which had already said true; B's own afterCompletion is not called. No exception was thrown, so @ControllerAdvice has nothing to handle.";
    return finish();
  }
  push("preB", "ok", "Interceptor B.preHandle returns true.");

  // 4. Handler work, which may throw.
  let thrownBy: HookId | null = null;
  if (info.exception !== null) {
    thrownBy = info.hook;
    if (thrownBy === "args") {
      push("args", "failed", `${info.exception} while reading the body.`);
    } else if (thrownBy === "controller") {
      if (fault === "no-route") {
        push("args", "ok", "Nothing to resolve.");
        push("controller", "failed", "ResourceHttpRequestHandler throws NoResourceFoundException.");
      } else {
        push("args", "ok", "Body parsed and validated.");
        push("controller", "failed", "ResponseStatusException(403) thrown by the controller.");
      }
    } else {
      push("args", "ok", "Body parsed and validated.");
      push("controller", "ok", "Controller calls the service through its proxy.");
      push("service", "failed", `${info.exception}: the proxy rolls the transaction back.`);
      transaction = "rolled back";
    }
  } else {
    push("args", "ok", "Body parsed and validated.");
    push("controller", "ok", "Controller calls the service through its proxy.");
    push("service", "ok", "Transaction committed.");
    transaction = "committed";
    push("render", "ok", "Converter writes the JSON; ResponseBodyAdvice runs first.");
    postHandleRan = true;
    push("post", "ok", "postHandle: B then A.");
    finishAfter(["B", "A"], null);
    push("logOut", "ok", "Logs the outgoing 200.");
    caption = "The happy path: every hook ran, and the unwinding is in reverse (postHandle and afterCompletion go B then A, the filter's after-code last).";
    return finish();
  }

  // 5. An exception was thrown: DispatcherServlet's resolvers.
  const ex = info.exception;
  const resolution = resolveException(ex, advice);
  if (resolution.kind === "advice") {
    adviceRan = true;
    status = resolution.status;
    respondedBy = `${resolution.handler} in @ControllerAdvice`;
    push("resolver", "handled", `${resolution.handler} returns ${status}.`);
    push("render", "ok", "The error DTO goes through the same converter and ResponseBodyAdvice.");
    finishAfter(["B", "A"], null);
    push("logOut", "ok", "chain.doFilter() returned normally.");
    caption =
      resolution.handler === "@ExceptionHandler(Exception)" && ["default", "status-exception"].includes(resolveException(ex, "specific").kind)
        ? `The catch-all matched ${ex}, which Spring would otherwise have mapped itself (or which carried its own status). Everything it catches becomes ${status}.`
        : `${ex} was resolved by ${resolution.handler}. postHandle was skipped; afterCompletion still ran, with ex = null because the exception was handled.`;
  } else if (resolution.kind === "status-exception" || resolution.kind === "default") {
    status = resolution.status;
    respondedBy = `${resolution.resolver} calling sendError(${status}); Boot's /error page writes the body`;
    errorPage = true;
    push("resolver", "handled", `${resolution.resolver} maps it to ${status} via sendError.`);
    finishAfter(["B", "A"], null);
    push("logOut", "ok", "chain.doFilter() returned normally.");
    caption = `No @ExceptionHandler matched, so ${resolution.resolver} answered ${status}. It only calls sendError, so the JSON body comes from the container's /error page, not from your advice.`;
  } else {
    status = 500;
    respondedBy = "Tomcat's /error page (Spring Boot's BasicErrorController)";
    errorPage = true;
    filterAfterRan = false;
    push("resolver", "failed", "No resolver handles it: DispatcherServlet rethrows.");
    finishAfter(["B", "A"], ex);
    caption = `Nothing handled ${ex}. afterCompletion still ran, but with ex = ${ex}; the exception then left the filter chain (code after chain.doFilter() was skipped) and Tomcat forwarded to /error for a generic 500.`;
  }
  return finish();

  /** Derives each hook's final state from the steps, and the "skipped" reasons. */
  function finish(): RequestRun {
    const hooks = {} as RequestRun["hooks"];
    for (const hook of HOOKS) {
      const last = [...steps].reverse().find((s) => s.hook === hook);
      if (last) hooks[hook] = { status: last.outcome, text: last.text };
      else hooks[hook] = { status: "skipped", text: skippedReason(hook) };
    }
    if (errorPage) {
      hooks.errorPage = { status: "handled", text: `Container forwards to /error, which renders the ${status} body.` };
      steps.push({ hook: "errorPage", outcome: "handled", text: hooks.errorPage.text });
    }
    return {
      steps,
      hooks,
      status,
      respondedBy,
      adviceRan,
      reachedDispatcher,
      postHandleRan,
      afterCompletionBy: afterBy,
      afterCompletionEx: afterEx,
      filterAfterRan,
      transaction,
      caption,
    };
  }

  function skippedReason(hook: HookId): string {
    switch (hook) {
      case "post":
        return "Skipped: postHandle only runs after a successful handler.";
      case "after":
        return "Skipped: no interceptor had run.";
      case "logOut":
        return "Skipped: the exception skipped the code after chain.doFilter().";
      case "resolver":
        return "Not needed: no exception reached DispatcherServlet.";
      case "render":
        return "Skipped: no body was produced here.";
      case "errorPage":
        return "Not needed: the response was already complete.";
      case "dispatch":
      case "preA":
      case "preB":
        return "Never reached.";
      default:
        return "Never reached.";
    }
  }
}
