/** Text and data for the Spring execution contexts page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { DataTableRow } from "@/components/concept/data-table";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "a new hire’s onboarding checklist and exit interview, once per employee", stands_for: "@PostConstruct / @PreDestroy, once per bean" },
  { analogy: "HR policy applied to every new hire, such as the badge photo and laptop", stands_for: "a BeanPostProcessor, run on every bean" },
  {
    analogy: "delegating a task to a coworker and moving on; you only hear it went wrong if you ask for a status report or someone collects failures",
    stands_for: "@Async, with the Future you read or the AsyncUncaughtExceptionHandler",
  },
  { analogy: "a notice on the company bulletin board that you don’t know who reads", stands_for: "publishEvent() and an @EventListener" },
  {
    analogy: "the same notice, held back until the board meeting that approves the numbers has ended successfully",
    stands_for: "@TransactionalEventListener(AFTER_COMMIT)",
  },
  { analogy: "a typo in that notice can’t un-approve the numbers", stands_for: "a failure after the commit can’t roll it back" },
  { analogy: "a letter mailed to a supplier in another building, which survives a power cut here", stands_for: "a message queue and its consumer" },
  {
    analogy: "a visitor badge that tells every door who is walking the halls, and doesn’t follow them into another building",
    stands_for: "RequestContextHolder, SecurityContextHolder and MDC, which stay on their thread unless a TaskDecorator hands over a fresh one",
  },
];

export const COMPARE_CODE = `@Service
class OrderService(
    private val repository: OrderRepository,
    private val notifier: Notifier,
    private val publisher: ApplicationEventPublisher,
) {
    @Transactional
    fun placeOrder(req: OrderRequest): Order {
        val order = repository.save(Order(req))
        notifier.send(order)                          // inline, @Async, or via an event: pick one
        publisher.publishEvent(OrderPlaced(order.id)) // @EventListener, @TransactionalEventListener
        return order
    }
}`;

export const SELF_INVOCATION_CODE = `@Service
class Notifier {
    @Async
    fun send(order: Order) { /* ... */ }

    fun sendAll(orders: List<Order>) {
        orders.forEach { send(it) } // this.send(): the raw object, not the proxy, so @Async does nothing
    }
}

// Fix: call it from another bean, so the call goes through the proxy.
@Service
class BatchNotifier(private val notifier: Notifier) {
    fun sendAll(orders: List<Order>) = orders.forEach { notifier.send(it) }
}`;

export const BEAN_CODE = `@Component
class CacheWarmer(private val cache: Cache) {
    @PostConstruct
    fun warmUp() = cache.load()   // once, after the fields are injected

    @PreDestroy
    fun flush() = cache.persist() // once, before shutdown
}`;

export const ASYNC_CODE = `@Service
class ReportService {
    @Async
    fun generate(orderId: Long): CompletableFuture<Report> =
        CompletableFuture.completedFuture(build(orderId)) // runs on a pooled thread, the caller doesn't block
}`;

export const EVENT_CODE = `@Component
class EmailListener(private val emailClient: EmailClient) {
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    fun onOrderPlaced(event: OrderPlacedEvent) {
        emailClient.sendConfirmation(event.orderId) // only runs if the order actually committed
    }
}`;

export const REQUEST_CONTEXT_CODE = `@Service
class AuditService {
    private val log = LoggerFactory.getLogger(javaClass)

    fun logAccess() {
        val request = (RequestContextHolder.currentRequestAttributes() as ServletRequestAttributes).request
        log.info("access from {}", request.remoteAddr) // no need to pass HttpServletRequest through every layer
    }
}`;

export const HANDLER_CODE = `// @Async void: one handler for every @Async void method, the async world's @RestControllerAdvice
@Configuration
@EnableAsync
class AsyncConfig : AsyncConfigurer {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun getAsyncUncaughtExceptionHandler() =
        AsyncUncaughtExceptionHandler { ex, method, _ -> log.error("async method {} failed", method.name, ex) }
}

// @Scheduled: one handler for every scheduled task
@Configuration
@EnableScheduling
class SchedulingConfig : SchedulingConfigurer {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun configureTasks(registrar: ScheduledTaskRegistrar) {
        registrar.setErrorHandler { ex -> log.error("scheduled task failed", ex) }
    }
}

// @KafkaListener: decides retry vs dead-letter, not just logging
@Bean
fun kafkaListenerContainerFactory(kafkaTemplate: KafkaOperations<Any, Any>): ConcurrentKafkaListenerContainerFactory<Any, Any> =
    ConcurrentKafkaListenerContainerFactory<Any, Any>().apply {
        setCommonErrorHandler(DefaultErrorHandler(DeadLetterPublishingRecoverer(kafkaTemplate)))
    }`;

export const BEAN_HOOK_ROWS: DataTableRow[] = [
  { key: "pc", cells: [<code key="a">@PostConstruct</code>, "After dependency injection, before the bean is in service", "Init logic that needs injected fields"] },
  { key: "pd", cells: [<code key="a">@PreDestroy</code>, "Just before the container destroys the bean", "Cleanup: close a pool, flush a buffer"] },
  {
    key: "ib",
    cells: [
      <>
        <code>InitializingBean</code> / <code>DisposableBean</code>
      </>,
      "The same two moments, interface-based",
      "Rarely used directly now; the annotations are preferred",
    ],
  },
  { key: "bm", cells: [<code key="a">@Bean(initMethod, destroyMethod)</code>, "The same two moments, for classes you don’t own", "Wire lifecycle methods without editing a third-party class"] },
  {
    key: "bpp",
    cells: [<code key="a">BeanPostProcessor</code>, "Before and after every bean’s initialisation, container-wide", "How Spring implements @Autowired and AOP proxies; write one to intercept all beans"],
  },
  {
    key: "bfpp",
    cells: [<code key="a">BeanFactoryPostProcessor</code>, "After bean definitions load, before any bean exists", "Modify the definitions themselves, such as ${…} placeholder resolution"],
  },
  { key: "run", cells: [<code key="a">ApplicationRunner</code> , "Once, right after the whole context has started", "Seed data, warm a cache, validate config"] },
  { key: "sl", cells: [<code key="a">SmartLifecycle</code>, "start() and stop(), ordered by getPhase()", "Components that must start after other infrastructure, like a listener waiting for a warm cache"] },
];

export const ASYNC_ROWS: DataTableRow[] = [
  { key: "t", cells: ["Raw Thread / ExecutorService.submit()", "A thread you manage", "No Spring involvement: you own the pool and its lifecycle"] },
  { key: "a", cells: [<code key="a">@Async</code>, "A Spring-managed thread pool", "Proxy-based like @Transactional, so self-invocation bypasses it; returns void, Future or CompletableFuture"] },
  { key: "cf", cells: ["CompletableFuture composition", "Whatever executor you chain it with", "Plain Java; often used to fan out several @Async calls and combine them"] },
  { key: "s", cells: [<code key="a">@Scheduled</code>, "A scheduled thread pool, on a timer", "Recurring background work, triggered by no request"] },
  { key: "d", cells: ["DeferredResult / Callable / WebAsyncTask", "The request thread is released while work continues elsewhere", "Covered as WebAsyncManager in the request lifecycle page"] },
  { key: "q", cells: ["@KafkaListener / @RabbitListener / @JmsListener", "Another process, possibly another machine", "Survives restarts: the only option here with durability"] },
];

export const EVENT_ROWS: DataTableRow[] = [
  { key: "e", cells: [<code key="a">publishEvent()</code>, "Synchronous: same thread, same transaction", "Decouples publisher from listener: the publisher doesn’t know who listens"] },
  { key: "ea", cells: [<><code>@EventListener</code> + <code>@Async</code></>, "Asynchronous, on a pooled thread", "Makes one listener non-blocking"] },
  {
    key: "te",
    cells: [
      <code key="a">@TransactionalEventListener</code>,
      "Deferred to a transaction boundary: BEFORE_COMMIT, AFTER_COMMIT (default), AFTER_ROLLBACK, AFTER_COMPLETION",
      "For a listener that should only run if the originating transaction succeeds. Published with no active transaction, it is dropped unless fallbackExecution = true",
    ],
  },
];

export const HOLDER_ROWS: DataTableRow[] = [
  { key: "r", cells: [<code key="a">RequestContextHolder</code>, "The current HttpServletRequest / response and locale, reachable from a service with no request parameter"] },
  { key: "s", cells: [<code key="a">SecurityContextHolder</code>, "The current Authentication and principal"] },
  { key: "m", cells: ["MDC (SLF4J)", "Logging correlation ids, attached to every log line without threading them through signatures"] },
  { key: "c", cells: ["Reactor Context (WebFlux)", "The reactive equivalent: not thread-bound, since a chain hops threads, so it travels with the subscription"] },
];

export const ERROR_ROWS: DataTableRow[] = [
  {
    key: "bean",
    cells: [
      "Bean lifecycle hooks, runners",
      "Fails that bean’s creation and takes down the whole ApplicationContext (BeanCreationException); the app never starts. A runner that throws does the same, since run() rethrows. The exception: @PreDestroy runs at shutdown, so it is just logged and the other beans still close.",
    ],
  },
  { key: "thread", cells: ["Raw Thread / submit(Runnable)", "The thread dies, the default handler prints to stderr, and nothing tells the starter. submit(Callable) captures it in the Future, surfacing as ExecutionException on get()."] },
  { key: "av", cells: [<code key="a">@Async void</code>, "The caller already returned, so it goes to AsyncUncaughtExceptionHandler (default: log it)."] },
  { key: "af", cells: [<><code>@Async</code> + Future / CompletableFuture</>, "Captured in the future; it surfaces only if the caller calls get() or chains exceptionally() / handle(). Ignore the future and the failure is invisible. Neither @Async flavour inherits the caller’s transaction."] },
  {
    key: "sch",
    cells: [
      <code key="a">@Scheduled</code>,
      "Caught and logged by the default error handler (log and suppress for repeating tasks; a one-shot task’s error is propagated), and the next run still fires. The default scheduler is one thread, so a slow job delays every other @Scheduled task.",
    ],
  },
  { key: "msg", cells: ["Message listeners", "Whatever the container’s error handler and ack mode say: typically retry with backoff, then a dead-letter topic or the message is discarded."] },
  {
    key: "es",
    cells: [
      <code key="a">@EventListener</code>,
      "Propagates straight back to publishEvent(), so it can roll back a @Transactional publisher like any inline exception. SimpleApplicationEventMulticaster stops at the first listener that throws: the listeners that haven’t run yet are skipped.",
    ],
  },
  { key: "ea", cells: [<><code>@EventListener</code> + <code>@Async</code></>, "Like any @Async void method: AsyncUncaughtExceptionHandler, never the publisher."] },
  {
    key: "ac",
    cells: [
      <><code>AFTER_COMMIT</code> / <code>afterCommit()</code></>,
      "Can’t roll anything back, but is not swallowed: it propagates out of the commit to the caller of the @Transactional method, and the other after-commit callbacks still run. In AFTER_COMMIT the transaction’s resources are still bound, so database work there needs REQUIRES_NEW to be written.",
    ],
  },
  { key: "bc", cells: [<code key="a">beforeCommit()</code>, "Can still abort the commit, turning it into a rollback."] },
  { key: "co", cells: [<code key="a">afterCompletion()</code>, "Only logged: the outcome is already fixed."] },
  {
    key: "amb",
    cells: [
      "Ambient holders",
      "RequestContextHolder.currentRequestAttributes() throws IllegalStateException: No thread-bound request found off a request thread. SecurityContextHolder.getContext().getAuthentication() never throws: on a thread where no context was set it returns null (on a request thread, Spring Security’s anonymous filter would have set an anonymous token), so the bug shows up as a later NullPointerException or as silently acting with no user.",
    ],
  },
  { key: "scope", cells: ["@RequestScope / @SessionScope beans", "Used from a non-request thread they fail the same way, at the scoped proxy’s first method call, not at injection: BeanCreationException wrapping IllegalStateException: No thread-bound request found."] },
];

export const HANDLER_ROWS: DataTableRow[] = [
  { key: "req", cells: ["Request path (baseline)", <><code>@ExceptionHandler</code> in a <code>@RestControllerAdvice</code></>, "The reference point: matched globally, by exception type."] },
  { key: "av", cells: [<code key="a">@Async void</code>, <code key="b">AsyncUncaughtExceptionHandler</code>, "Just as central: one bean for every @Async void method. It does not cover Future-returning methods; those need exceptionally() / handle() at each call site."] },
  { key: "sch", cells: [<code key="a">@Scheduled</code>, <code key="b">ErrorHandler via SchedulingConfigurer</code>, "Central the same way: set once, applies to every task registered through it."] },
  { key: "msg", cells: ["Kafka / Rabbit / JMS listeners", "CommonErrorHandler / RabbitListenerErrorHandler / ErrorHandler", "The closest analogue: a dedicated bean, set on the container factory or per listener, that decides retry vs dead-letter vs discard."] },
  { key: "es", cells: [<><code>@EventListener</code> (sync)</>, "None", "Weakest: try/catch inside each listener, or replace the ApplicationEventMulticaster to change stop-on-first-failure globally."] },
  { key: "bean", cells: ["Bean hooks, runners", <code key="b">ApplicationListener&lt;ApplicationFailedEvent&gt;</code>, "Observational only: it fires after startup has failed, to log or alert before exit. The real fix is a try/catch inside the hook."] },
  { key: "tx", cells: ["Transaction hooks, @TransactionalEventListener", "None", "Try/catch inside the callback. Without one, an after-commit failure goes to the caller and an after-completion failure is only logged."] },
];

export const CTX_ROWS: DataTableRow[] = [
  { key: "r", cells: [<code key="a">@RequestScope</code>, "One instance per HTTP request; built on RequestContextHolder"] },
  { key: "s", cells: [<code key="a">@SessionScope</code>, "One per HTTP session"] },
  { key: "a", cells: [<code key="a">@ApplicationScope</code>, "Effectively a singleton, made explicit"] },
  { key: "rf", cells: [<code key="a">@RefreshScope</code>, "Spring Cloud Config: rebuilds the bean when configuration changes"] },
];

export const T = "Thread / @Async";
export const E = "ApplicationEventPublisher";
export const Q = "Message queue";
export const DECIDE_OPTIONS = [T, E, Q];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Does the work need to survive this JVM crashing or restarting?",
    answers: { [T]: "No", [E]: "No: same process, same lifetime", [Q]: "Yes" },
    examples: {
      [T]: "A report generation a user can simply re-request",
      [E]: "Refreshing an in-memory cache after an update",
      [Q]: "An order-confirmation email queued in Kafka, still there after a deploy restarts the consumer",
    },
  },
  {
    question: "Does another process or service need to react, not just another class?",
    answers: { [T]: "No: stays in-process", [E]: "No: stays in-process", [Q]: "Yes" },
    examples: {
      [T]: "Resizing an uploaded image inside the same app",
      [E]: "An audit listener in the same app logging every order",
      [Q]: "A separate inventory service reacting to OrderPlaced",
    },
  },
  {
    question: "Do you need built-in retry, backoff and dead-lettering?",
    answers: { [T]: "No: you would hand-roll retries", [E]: "No: a failed listener just throws to the publisher", [Q]: "Yes: brokers give redelivery and DLQs" },
    examples: {
      [T]: "A best-effort cache warm-up that is fine to skip",
      [E]: "A synchronous validation listener that should fail the request",
      [Q]: "A payment webhook that must be retried for hours",
    },
  },
  {
    question: "Is it only “don’t block the caller while this finishes”?",
    answers: { [T]: "Yes: the lowest ceremony", [E]: "Overkill for this alone", [Q]: "Overkill for this alone" },
    examples: {
      [T]: "Generating a PDF while the page returns “we’ll email it”",
      [E]: "Publishing an event nobody else will ever consume",
      [Q]: "Standing up a broker for one fire-and-forget call",
    },
  },
  {
    question: "Should new reactions be addable without touching the publisher?",
    answers: { [T]: "No: caller and callee stay coupled", [E]: "Yes: that is what @EventListener buys", [Q]: "Yes, across service boundaries too" },
    examples: {
      [T]: "A service that calls exactly one helper",
      [E]: "Adding a “send a welcome gift” listener to UserRegistered without editing the signup code",
      [Q]: "A new analytics team subscribing to the same topic with no change to the producer",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Which thread, which transaction, who hears the exception:</strong> those three facts decide every hook’s failure mode, so
    ask them before choosing a mechanism.
  </>,
  <>
    <strong>Inline calls and synchronous @EventListeners share the caller’s stack and transaction:</strong> a failure rolls the order
    back and reaches the caller. One failing listener also skips the ones after it.
  </>,
  <>
    <strong>@Async work leaves the transaction and the caller behind:</strong> a void failure goes to the AsyncUncaughtExceptionHandler,
    a CompletableFuture failure waits in the future and is lost if nobody reads it, and blocking on get() inside the transaction turns
    it back into a rollback.
  </>,
  <>
    <strong>Self-invocation bypasses the proxy:</strong> this.send() runs synchronously on the caller’s thread, so @Async silently
    does nothing and a failure rolls the caller back. Call it through another bean.
  </>,
  <>
    <strong>After-commit hooks can’t roll back, but they can still throw to the caller:</strong> the order is saved yet the caller
    sees an error, so make the retry idempotent. Only afterCompletion failures are merely logged.
  </>,
  <>
    <strong>@Scheduled has no caller at all:</strong> the ErrorHandler’s log line is the only record, the job keeps firing, and the
    default scheduler is a single thread.
  </>,
  <>
    <strong>Thread-bound context (request, security, MDC) doesn’t cross threads for free:</strong> propagate it with a TaskDecorator,
    and never expect a transaction to follow.
  </>,
];
