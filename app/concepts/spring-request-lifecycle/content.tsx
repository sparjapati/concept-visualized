/** Text and data for the Spring request lifecycle page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const AIRPORT_ANALOGY: AnalogyItem[] = [
  { analogy: "the terminal building that lets any traveller in", stands_for: "Tomcat" },
  {
    analogy: "the terminal-wide security checkpoint, the same for every airline; turn a traveller away here and the airline never hears of it",
    stands_for: "servlet filters, including the Spring Security chain: a 401 or 403 here means DispatcherServlet and @ControllerAdvice never run",
  },
  { analogy: "the central information desk that reads your ticket and points you to a gate", stands_for: "DispatcherServlet with HandlerMapping" },
  {
    analogy: "one airline's check-in staff, who see only their own travellers and can stop you before the gate; they log your departure in reverse order",
    stands_for: "interceptors: preHandle (return false to stop you), then postHandle and afterCompletion",
  },
  {
    analogy: "the gate agent, who first has your boarding pass scanned and checked for being readable and complete",
    stands_for: "the controller, after argument resolution: the message converter and @Valid",
  },
  { analogy: "a supervisor opening the log book before the gate agent's shift and closing it after", stands_for: "the AOP proxy starting and committing a @Transactional transaction" },
  { analogy: "the airline's operations desk and its reservation system", stands_for: "the service, the repository and the database" },
  {
    analogy: "the boarding-pass printer, then a customs stamp on every outgoing passenger's paperwork, whatever the airline",
    stands_for: "the message converter serialising the response, then ResponseBodyAdvice",
  },
  {
    analogy: "if something goes wrong at the gate you are redirected to a customer-service desk that issues a replacement slip, which still gets the stamp and still leaves through the checkpoint",
    stands_for: "an @ExceptionHandler and its error DTO, which pass through the same converter and ResponseBodyAdvice",
  },
  { analogy: "if no desk can help, the terminal's general-enquiries counter prints a generic apology", stands_for: "Tomcat's /error page (Spring Boot's BasicErrorController)" },
];

export const FILTER_CODE = `// 2. Filter: servlet-spec level, runs for every request regardless of routing
class RequestLoggingFilter : Filter {
    override fun doFilter(req: ServletRequest, res: ServletResponse, chain: FilterChain) {
        log.info("incoming: {}", req)
        chain.doFilter(req, res)        // -> next filter, then eventually DispatcherServlet
        log.info("outgoing: {}", res)   // runs on the way back out (skipped if doFilter throws)
    }
}

// 5. Interceptor: Spring MVC-specific, only for requests that matched a handler
class AuthInterceptor : HandlerInterceptor {
    override fun preHandle(req: HttpServletRequest, res: HttpServletResponse, handler: Any): Boolean =
        isAuthorized(req, handler)      // false short-circuits the request here
}`;

export const BODY_ADVICE_CODE = `// 6. RequestBodyAdvice: input-side mirror of ResponseBodyAdvice, wraps the @RequestBody read
@RestControllerAdvice
class DecryptingBodyAdvice : RequestBodyAdvice {
    override fun supports(param: MethodParameter, targetType: Type, converterType: Class<out HttpMessageConverter<*>>) =
        true                            // apply to every @RequestBody

    override fun beforeBodyRead(input: HttpInputMessage, param: MethodParameter, targetType: Type, converterType: Class<out HttpMessageConverter<*>>) =
        decrypt(input)                  // runs before the message converter parses JSON

    override fun afterBodyRead(body: Any, input: HttpInputMessage, param: MethodParameter, targetType: Type, converterType: Class<out HttpMessageConverter<*>>) =
        body                            // runs after conversion, before the controller sees it

    override fun handleEmptyBody(body: Any?, input: HttpInputMessage, param: MethodParameter, targetType: Type, converterType: Class<out HttpMessageConverter<*>>) =
        body                            // called instead of the above when there's no request body at all
}`;

export const CONTROLLER_CODE = `// 7-9. Controller calling a @Transactional service through an AOP proxy
@RestController
class OrderController(private val orderService: OrderService) {  // injected: a proxy, not the raw bean
    @PostMapping("/orders")
    fun placeOrder(@Valid @RequestBody request: OrderRequest): OrderResponse =
        orderService.placeOrder(request)
}

@Service
class OrderService {
    @Transactional                      // the proxy starts the transaction before this runs
    fun placeOrder(request: OrderRequest): OrderResponse { TODO() }
}`;

export const RESPONSE_ADVICE_CODE = `// 15. ResponseBodyAdvice: global hook over every @ResponseBody / ResponseEntity result
@RestControllerAdvice
class EnvelopeAdvice : ResponseBodyAdvice<Any> {
    override fun supports(returnType: MethodParameter, converterType: Class<out HttpMessageConverter<*>>) =
        true                            // apply to every response

    override fun beforeBodyWrite(body: Any?, returnType: MethodParameter, mediaType: MediaType,
                                 converterType: Class<out HttpMessageConverter<*>>,
                                 request: ServerHttpRequest, response: ServerHttpResponse): Any =
        Envelope(body)                  // wrap every response the same way
}`;

export const EXCEPTION_CODE = `@RestControllerAdvice
class GlobalExceptionHandler {
    @ExceptionHandler(EntityNotFoundException::class)
    fun handleNotFound(ex: EntityNotFoundException): ResponseEntity<ErrorResponse> =
        ResponseEntity.status(404).body(ErrorResponse(ex.message))
}`;

export const BEANS_COLUMNS = ["Bean", "Role"];
export const BEANS: DataTableRow[] = [
  {
    key: "adapter",
    cells: [
      <code key="a">HandlerAdapter</code>,
      <>
        (<code>RequestMappingHandlerAdapter</code>) <code>DispatcherServlet</code> never calls the controller directly. The adapter resolves every
        argument (via the registered <code>HandlerMethodArgumentResolver</code>s) and applies the return value (via{" "}
        <code>HandlerMethodReturnValueHandler</code>s), which is what triggers the message-converter steps.
      </>,
    ],
  },
  {
    key: "configurer",
    cells: [
      <code key="c">WebMvcConfigurer</code>,
      <>
        The central customisation hook: override its methods to register your own interceptors, message converters, CORS mappings, formatters and
        argument resolvers in one place instead of scattering unrelated <code>@Bean</code> definitions.
      </>,
    ],
  },
  {
    key: "validator",
    cells: [
      <code key="v">Validator</code>,
      <>
        (<code>LocalValidatorFactoryBean</code>) Runs Bean Validation (<code>@Valid</code>/<code>@Validated</code>) against a resolved{" "}
        <code>@RequestBody</code>/<code>@ModelAttribute</code> argument, after <code>RequestBodyAdvice.afterBodyRead()</code> but before the controller
        runs. A failure throws <code>MethodArgumentNotValidException</code>, caught by <code>ExceptionHandlerExceptionResolver</code> like any other
        exception.
      </>,
    ],
  },
  {
    key: "conversion",
    cells: [
      <>
        <code>ConversionService</code> / <code>Formatter&lt;T&gt;</code>
      </>,
      <>
        Converts <code>@PathVariable</code>/<code>@RequestParam</code> strings into typed arguments (<code>&quot;2024-01-01&quot;</code> to{" "}
        <code>LocalDate</code>): the non-body counterpart to <code>HttpMessageConverter</code>.
      </>,
    ],
  },
  {
    key: "mapper",
    cells: [
      <code key="m">ObjectMapper</code>,
      <>
        The Jackson serializer/deserializer that <code>MappingJackson2HttpMessageConverter</code> delegates to in both directions. Customise it
        (naming strategy, date format, unknown-property handling) via a <code>Jackson2ObjectMapperBuilderCustomizer</code> bean rather than replacing
        the converter by hand. (Spring Framework 7 and Boot 4 move to Jackson 3 and rename the converter <code>JacksonJsonHttpMessageConverter</code>.)
      </>,
    ],
  },
  {
    key: "cors",
    cells: [
      <code key="co">CorsConfigurationSource</code>,
      <>
        The central CORS policy, consulted by <code>HandlerMapping</code> for preflight (<code>OPTIONS</code>) requests and by the CORS filter:
        configure allowed origins and methods once instead of scattering <code>@CrossOrigin</code> across controllers.
      </>,
    ],
  },
  {
    key: "async",
    cells: [
      <>
        <code>AsyncTaskExecutor</code> / <code>WebAsyncManager</code>
      </>,
      <>
        Backs async controller return types (<code>Callable</code>, <code>DeferredResult</code>, <code>CompletableFuture</code>). The request thread
        goes back to Tomcat&apos;s pool while the work runs elsewhere; the result is processed on a second dispatch through the same message-converter
        pipeline.
      </>,
    ],
  },
];

export const FILTER = "Servlet filter";
export const INTERCEPTOR = "Interceptor";
export const AOP = "AOP / @ControllerAdvice";
export const DECIDE_OPTIONS = [FILTER, INTERCEPTOR, AOP];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Must it run for every request, even one that matches no controller?",
    answers: { [FILTER]: "Yes: it runs before routing", [INTERCEPTOR]: "No: only mapped handlers", [AOP]: "No: only controller and bean calls" },
    examples: {
      [FILTER]: "Request logging that must also record 404s and 401s",
      [INTERCEPTOR]: "Per-route metrics for real endpoints only",
      [AOP]: "Not applicable to unmatched URLs",
    },
  },
  {
    question: "Does it need to know which controller method will run?",
    answers: { [FILTER]: "No: it sees only the raw request", [INTERCEPTOR]: "Yes: it receives the handler", [AOP]: "Yes: the aspect targets annotated methods" },
    examples: {
      [FILTER]: "A rate limiter keyed by client IP",
      [INTERCEPTOR]: "An @RequiresTenant check that reads the method's annotations",
      [AOP]: "@Transactional or @Cacheable on a service method",
    },
  },
  {
    question: "Must it wrap or replace the request or response stream?",
    answers: {
      [FILTER]: "Yes: it can substitute request and response wrappers",
      [INTERCEPTOR]: "No",
      [AOP]: "Partly: RequestBodyAdvice and ResponseBodyAdvice, for @RequestBody and @ResponseBody only",
    },
    examples: {
      [FILTER]: "Caching the body so it can be read twice",
      [INTERCEPTOR]: "Not possible here",
      [AOP]: "Wrapping every response in a standard envelope",
    },
  },
  {
    question: "Must it turn errors thrown inside controllers into responses in one place?",
    answers: {
      [FILTER]: "No: it never sees exceptions the resolvers handled",
      [INTERCEPTOR]: "Only observe them, in afterCompletion",
      [AOP]: "Yes: @ExceptionHandler in @ControllerAdvice",
    },
    examples: {
      [FILTER]: "Not applicable",
      [INTERCEPTOR]: "Recording the duration and the exception for metrics",
      [AOP]: "One error DTO for every EntityNotFoundException",
    },
  },
  {
    question: "Is it authentication, deciding who you are?",
    answers: { [FILTER]: "Yes: Spring Security's filter chain", [INTERCEPTOR]: "Rarely: too late, after mapping", [AOP]: "No" },
    examples: {
      [FILTER]: "Bearer-token validation returning 401",
      [INTERCEPTOR]: "Not recommended",
      [AOP]: "Not applicable (method security is the exception: @PreAuthorize)",
    },
  },
];

export const GOTCHAS: Pitfall[] = [
  {
    mistake: "Calling a @Transactional method from another method in the same class",
    consequence:
      "AOP advice applies only when a call goes through the proxy, that is, from another bean. this.placeOrder(...) bypasses the proxy, so the transaction silently never starts.",
  },
  {
    mistake: "Assuming interceptors run for every request, like filters",
    consequence:
      "Filters run for everything Tomcat receives, including 404s. Interceptors run only for requests mapped to a handler (in Spring Boot 3.2+ that includes the static-resource fallback that answers unmatched URLs).",
  },
  {
    mistake: "Cleaning up in postHandle",
    consequence:
      "postHandle is skipped when an exception occurred or a preHandle returned false. Release what preHandle acquired in afterCompletion, which runs for every interceptor whose preHandle returned true (not the one that returned false).",
  },
  {
    mistake: "Writing a catch-all @ExceptionHandler(Exception::class) without extending ResponseEntityExceptionHandler",
    consequence:
      "It matches first, so malformed JSON, failed validation, missing routes and ResponseStatusException all come out as the catch-all's response, usually a 500 instead of the 400, 404 or 403 Spring would have chosen.",
  },
  {
    mistake: "Expecting @ControllerAdvice to format a 401 or 403 from Spring Security, or an exception thrown in a filter",
    consequence:
      "Those happen before DispatcherServlet, so no advice runs. Supply an AuthenticationEntryPoint and AccessDeniedHandler, or send filter errors through the HandlerExceptionResolver bean.",
  },
  {
    mistake: "Assuming async requests run the pipeline once",
    consequence:
      "A Callable or DeferredResult dispatches twice: the first dispatch ends in afterConcurrentHandlingStarted instead of postHandle and afterCompletion, and preHandle runs again on the second.",
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A request crosses three layers in order:</strong> servlet filters (Tomcat&apos;s world, including Spring Security), then
    DispatcherServlet and its interceptors (Spring MVC&apos;s world), then your controller, service and repository.
  </>,
  <>
    <strong>Who handles a failure depends on the layer.</strong> A 401 or 403 from the security chain and an exception in a filter never reach{" "}
    <code>@ControllerAdvice</code>; exceptions from argument resolution, the controller and below do.
  </>,
  <>
    <strong>Resolvers are tried in order:</strong> <code>@ExceptionHandler</code> (local, then advice, most specific type wins), then{" "}
    <code>@ResponseStatus</code>, then Spring&apos;s defaults. A catch-all <code>Exception</code> handler pre-empts the last two.
  </>,
  <>
    <strong>An error response takes the same exit as a success:</strong> your error DTO goes through the message converter and{" "}
    <code>ResponseBodyAdvice</code>, then <code>afterCompletion</code> and back through the filters.
  </>,
  <>
    <strong>Hooks differ in what they survive:</strong> <code>postHandle</code> needs success; <code>afterCompletion</code> runs for every interceptor
    whose <code>preHandle</code> said true; code after <code>chain.doFilter()</code> is skipped when an exception escapes.
  </>,
  <>
    <strong>The transaction belongs to the proxy,</strong> so it rolls back on a runtime exception before any resolver runs, and a self-call bypasses
    it entirely.
  </>,
];
