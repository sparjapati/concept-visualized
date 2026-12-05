/** Text and data for the exception handlers page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { DataTableRow } from "@/components/concept/data-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const DESK_ANALOGY: AnalogyItem[] = [
  { analogy: "A problem on the factory floor travels up to the shop counter", stands_for: "an exception thrown in a service or repository, caught by DispatcherServlet" },
  { analogy: "The counter tries a fixed list of desks in order", stands_for: "the HandlerExceptionResolver chain" },
  { analogy: "First the department's own help desk", stands_for: "a local @ExceptionHandler inside the controller that handled the request" },
  { analogy: "Then the company-wide complaints office, its windows tried in a set order", stands_for: "@ControllerAdvice beans, tried in @Order order" },
  { analogy: "Then the printed policy card for well-known cases", stands_for: "ResponseStatusExceptionResolver and DefaultHandlerExceptionResolver, which map @ResponseStatus, ResponseStatusException and Spring's own exceptions to a status code" },
  { analogy: "The first desk that accepts the complaint writes the reply letter, which leaves through the ordinary mailroom", stands_for: "the handler's return value, written by the message converters and ResponseBodyAdvice" },
  { analogy: "If no desk accepts it, the front-door guard hands out a generic “something went wrong” form", stands_for: "the servlet container forwarding to /error, where BasicErrorController writes a 500" },
  { analogy: "Problems at the entrance never reach the counter at all; the guard deals with them", stands_for: "exceptions in servlet filters, including the Spring Security chain, answered by an AuthenticationEntryPoint, an AccessDeniedHandler or /error" },
  { analogy: "A clerk at the first window who grabs every complaint, even ones the policy card would have answered correctly", stands_for: "a catch-all @ExceptionHandler(Exception::class) in the highest-priority advice, which turns Spring's own 400s, 404s and 405s and @PreAuthorize denials into a 500" },
];

export const RESOLVER_COLUMNS = ["Order", "Resolver", "Handles", "Body comes from"];
export const RESOLVERS: DataTableRow[] = [
  { key: "0", cells: ["0", <code key="r">DefaultErrorAttributes</code>, "Nothing: it only records the exception on the request so /error can describe it later", "n/a"] },
  { key: "1", cells: ["1", <code key="r">ExceptionHandlerExceptionResolver</code>, "Any exception with a matching @ExceptionHandler method", "Your handler's return value, through the normal message converters"] },
  { key: "2", cells: ["2", <code key="r">ResponseStatusExceptionResolver</code>, "ResponseStatusException, and exceptions whose class is annotated @ResponseStatus", "response.sendError(status), so the body is written by /error"] },
  { key: "3", cells: ["3", <code key="r">DefaultHandlerExceptionResolver</code>, "Spring MVC's own exceptions: unreadable body, @Valid failure, missing parameter, type mismatch, unsupported method or media type, no handler or resource found", "sendError, so again /error"] },
  { key: "none", cells: ["none", "(nothing matched)", "DispatcherServlet rethrows; the exception goes up through the filters to Tomcat", "/error, then BasicErrorController, status 500"] },
];

export const GLOBAL_HANDLER_CODE = `/** Client mistakes: the caller referenced something wrong. Log at WARN, show the message. */
open class ClientFaultException(val code: String, message: String) : RuntimeException(message)

class OrderNotFoundException(val orderId: Long) :
    ClientFaultException("ORDER_NOT_FOUND", "Order $orderId not found")

/** The app reached a state it should never be in. Log at ERROR, alert, show a generic message. */
open class ServerFaultException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

@RestControllerAdvice
class GlobalExceptionHandler : ResponseEntityExceptionHandler() {
    private val log = logger()

    @ExceptionHandler(ClientFaultException::class)
    fun handleClientFault(ex: ClientFaultException, request: HttpServletRequest): ProblemDetail {
        log.warn("client fault code={} uri={} message={}", ex.code, request.requestURI, ex.message)
        val status = if (ex is OrderNotFoundException) HttpStatus.NOT_FOUND else HttpStatus.BAD_REQUEST
        return ProblemDetail.forStatusAndDetail(status, ex.message ?: ex.code).apply {
            setProperty("code", ex.code)
        }
    }

    // Anything not matched above. Inside this bean, Spring's own exceptions still hit the more
    // specific handlers inherited from ResponseEntityExceptionHandler, so they keep their 4xx codes.
    @ExceptionHandler(Exception::class)
    fun handleUnexpected(ex: Exception, request: HttpServletRequest): ProblemDetail {
        log.error("unhandled exception method={} uri={}", request.method, request.requestURI, ex)
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error").apply {
            setProperty("code", "INTERNAL_SERVER_ERROR")
        }
    }
}`;

export const PROBLEM_JSON = `{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Order 42 not found",
  "instance": "/orders/42",
  "code": "ORDER_NOT_FOUND"
}`;

export const FIX_CODE = `// 1. Keep @PreAuthorize denials a 403 instead of letting the catch-all make them a 500.
@ExceptionHandler(AccessDeniedException::class)
fun handleAccessDenied(ex: AccessDeniedException): ProblemDetail =
    ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "Access denied").apply {
        setProperty("code", "FORBIDDEN")
    }

// 2. Send exceptions from your own filter through the same advice, so filters and controllers
//    share one error format.
@Component
class TenantFilter(
    @Qualifier("handlerExceptionResolver") private val resolver: HandlerExceptionResolver,
) : OncePerRequestFilter() {
    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        try {
            chain.doFilter(request, response)
        } catch (ex: TenantNotFoundException) {
            resolver.resolveException(request, response, null, ex)
        }
    }
}`;

export const SIGNAL_COLUMNS = ["You write", "What happens", "Use it when"];
export const SIGNALS: DataTableRow[] = [
  { key: "rse", cells: [<code key="c">throw ResponseStatusException(HttpStatus.NOT_FOUND, &quot;Order not found&quot;)</code>, <>ResponseStatusExceptionResolver (or your ResponseEntityExceptionHandler advice) maps it; the body comes from /error or as a ProblemDetail</>, "A one-off error in a controller, where a named exception class would be overkill"] },
  { key: "rs", cells: [<code key="c">@ResponseStatus(HttpStatus.CONFLICT) class DuplicateOrderException : RuntimeException()</code>, "The annotation fixes the status; the body comes from /error", "Rarely: it ties a domain exception to HTTP and gives you no control over the body"] },
  { key: "domain", cells: ["A domain exception plus a handler in @RestControllerAdvice", "Your handler builds the response", "The normal case: services throw domain exceptions, one advice maps them all"] },
  { key: "ere", cells: [<code key="c">ErrorResponseException</code>, "Subclass carries its own ProblemDetail; handled by ResponseEntityExceptionHandler", "Library code that wants a standard body without needing an advice"] },
  { key: "local", cells: ["A local @ExceptionHandler in one controller", "Wins over every advice for that controller", "One controller needs a different response for an exception that everyone else maps the same way"] },
];

export const WHERE_COLUMNS = ["Thrown from", "Reaches @ControllerAdvice?", "Who answers", "Typical status"];
export const WHERES: DataTableRow[] = [
  { key: "ctrl", cells: ["Controller, service or repository (request thread)", "Yes", "Your handler", "Whatever the handler sets"] },
  { key: "valid", cells: [<>@Valid @RequestBody failing</>, "Yes, as MethodArgumentNotValidException", "ResponseEntityExceptionHandler or DefaultHandlerExceptionResolver", "400"] },
  { key: "mv", cells: ["Method validation on controller parameters (Spring 6.1+, e.g. @Min on a @PathVariable)", "Yes, as HandlerMethodValidationException", "Same as above", "400"] },
  { key: "cv", cells: ["@Validated service method failing", "Yes, as ConstraintViolationException", "Only if you handle it; otherwise the catch-all or a 500", "500 unless mapped (map it to 400 if the input came from the client)"] },
  { key: "nrf", cells: ["No controller for the URL (Boot 3.2+)", "Yes, as NoResourceFoundException", "DefaultHandlerExceptionResolver, unless a catch-all swallows it", "404"] },
  { key: "filter", cells: ["A servlet filter", "No: it never reached DispatcherServlet", "Tomcat, then /error", "500"] },
  { key: "sec", cells: ["Spring Security filter chain (not logged in, wrong role)", "No", "AuthenticationEntryPoint / AccessDeniedHandler", "401 / 403"] },
  { key: "pre", cells: ["@PreAuthorize on a controller or service method", "Yes, as AccessDeniedException, because it is thrown inside the MVC call", "Your catch-all if you have one (wrongly a 500), else it propagates back to Security's ExceptionTranslationFilter", "403 unless a catch-all swallows it"] },
  { key: "async", cells: ["@Async method, @Scheduled job", "No: different thread, no request", "AsyncUncaughtExceptionHandler, the scheduler's error handler", "none: the caller already got its response"] },
  { key: "late", cells: ["After the response is committed (body partly streamed)", "Handler may run, but cannot change the status", "The connection may just be cut", "Whatever was already sent"] },
];

export const LOCAL = "Local @ExceptionHandler";
export const GLOBAL = "Domain exception + @RestControllerAdvice";
export const INLINE = "throw ResponseStatusException";
export const DECIDE_OPTIONS = [LOCAL, GLOBAL, INLINE];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Who throws it?",
    answers: { [LOCAL]: "Only this controller, or a library only this controller calls", [GLOBAL]: "Services and repositories, used from many endpoints", [INLINE]: "The controller itself, after a check it just made" },
    examples: {
      [LOCAL]: "A CSV import controller turning the parser's MalformedCsvException into a 400 with the bad line number",
      [GLOBAL]: "OrderService.get() throws OrderNotFoundException, used by the order, invoice and refund APIs",
      [INLINE]: "A controller rejecting ?pageSize=5000 because the limit is 100",
    },
  },
  {
    question: "Should the service layer know about HTTP?",
    answers: { [LOCAL]: "No: the controller translates", [GLOBAL]: "No: services throw domain exceptions, the advice translates", [INLINE]: "Yes, but only the controller throws it, so that is acceptable" },
    examples: {
      [LOCAL]: "The parser is a plain library with no HTTP types",
      [GLOBAL]: "OrderService is also called from a Kafka consumer, where an HTTP status means nothing",
      [INLINE]: "The status is decided in the web layer, next to the parameter",
    },
  },
  {
    question: "Does the client need a documented error code?",
    answers: { [LOCAL]: "Sometimes: one controller's special format", [GLOBAL]: "Yes: one consistent code across the whole API", [INLINE]: "Rarely: a status and a short reason are enough" },
    examples: {
      [LOCAL]: "A legacy partner endpoint that must keep its old XML error body",
      [GLOBAL]: "A mobile app switching on ORDER_NOT_FOUND vs ORDER_CANCELLED",
      [INLINE]: "An internal admin tool showing “page size too large”",
    },
  },
  {
    question: "Does the same exception need different responses on different endpoints?",
    answers: { [LOCAL]: "Yes: this controller differs from the rest", [GLOBAL]: "No: same exception, same response everywhere", [INLINE]: "Not applicable: each throw site picks its own status" },
    examples: {
      [LOCAL]: "/public/orders/{id} returns 404 for someone else's order (to hide that it exists), while the admin API returns 403",
      [GLOBAL]: "OrderNotFoundException is a 404 everywhere",
      [INLINE]: "Each endpoint chooses its own validation status",
    },
  },
];

export const GOTCHAS: Pitfall[] = [
  { mistake: "Unknown URLs and bad JSON return 500 instead of 404 / 400", consequence: "A catch-all Exception handler runs before the default resolvers. Extend ResponseEntityExceptionHandler, or do not catch Exception in an advice that does not." },
  { mistake: "A specific handler in one advice is ignored", consequence: "Another advice with a broader match has higher priority, and the first advice with any match wins. Keep one global advice, or put @Order(Ordered.LOWEST_PRECEDENCE) on catch-all advices." },
  { mistake: "A filter's exception ignores the advice's JSON format", consequence: "Filters run before DispatcherServlet. Delegate to the HandlerExceptionResolver bean from the filter." },
  { mistake: "@PreAuthorize failures return 500", consequence: "The catch-all handles AccessDeniedException. Map it to 403 explicitly." },
  { mistake: "A @ResponseStatus exception's message is not in the body", consequence: "/error hides message by default. Use an advice handler, or server.error.include-message=always if the messages are safe to show." },
  { mistake: "Clients see stack traces or SQL in errors", consequence: "A handler returns ex.message for server errors. Return a generic message plus a code for 5xx and log the details." },
  { mistake: "Errors from an @Async method vanish", consequence: "No request, no resolver chain. Return a CompletableFuture, or configure an AsyncUncaughtExceptionHandler." },
  { mistake: "A checked exception left half-saved data", consequence: "Checked exceptions do not roll back by default. Use @Transactional(rollbackFor = [Exception::class]), or use unchecked domain exceptions." },
];

export const TAKEAWAYS = [
  <>
    <strong>DispatcherServlet offers an exception to a fixed chain of resolvers;</strong> your <code>@ExceptionHandler</code> methods run first, and the first resolver that handles it wins.
  </>,
  <>
    <strong>Local handlers beat advices; inside one bean the closest exception type wins; across advices, the first matching advice wins.</strong>
  </>,
  <>
    <strong>Extend <code>ResponseEntityExceptionHandler</code></strong> so a catch-all does not turn Spring&apos;s own 4xx errors into 500s, and return <code>ProblemDetail</code> for one standard error body.
  </>,
  <>
    <strong>Filters, the Security filter chain, <code>@Async</code> and <code>@Scheduled</code> are outside the chain;</strong> each needs its own handling.
  </>,
  <>
    <strong>5xx responses get a generic message and a code;</strong> only messages written for users go into 4xx responses; every handler logs.
  </>,
  <>
    <strong>The transaction has already committed or rolled back before a handler runs.</strong>
  </>,
];
