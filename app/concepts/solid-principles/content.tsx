/** Text and data for the SOLID principles page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const FIVE: DataTableRow[] = [
  row("s", <strong key="s">S</strong>, "Single Responsibility", "Two unrelated reasons to change colliding in one class"),
  row("o", <strong key="o">O</strong>, "Open/Closed", "Having to edit working, tested code to add a variant"),
  row("l", <strong key="l">L</strong>, "Liskov Substitution", "A subtype quietly breaking code written against its parent"),
  row("i", <strong key="i">I</strong>, "Interface Segregation", "A client forced to know about methods it never calls"),
  row("d", <strong key="d">D</strong>, "Dependency Inversion", "Business policy having to change because a vendor did"),
];

export const SRP_BAD = `// Three different actors demand changes to this one class.
class OrderService(private val repository: OrderRepository) {

    fun place(order: Order): Order = repository.save(order)          // Finance owns tax/discount rules

    fun renderInvoicePdf(order: Order): ByteArray = TODO()           // Design owns the invoice layout

    fun emailInvoice(order: Order) = TODO()                          // Marketing owns the email copy
}`;

export const SRP_GOOD = `// One actor each.
class OrderService(private val repository: OrderRepository) {
    fun place(order: Order): Order = repository.save(order)
}

class InvoiceRenderer {
    fun renderPdf(order: Order): ByteArray = TODO()
}

class InvoiceMailer(private val notifier: OrderNotifier) {
    fun send(order: Order, pdf: ByteArray) = TODO()
}`;

export const SRP_ANALOGY: AnalogyItem[] = [
  { analogy: "one person cooks, waits tables and does the books", stands_for: "one class with three actors" },
  { analogy: "the tax rules change and the kitchen closes while they are at the accountant", stands_for: "a change for one actor blocks the others" },
  { analogy: "the chef does dozens of things, and that is fine", stands_for: "SRP is not “one method per class”" },
  { analogy: "only one boss can hand the chef new instructions", stands_for: "one reason to change" },
];

export const OCP_BAD = `// Every new provider means editing a function that already worked,
// retesting every existing branch, and colliding with other teams in one file.
fun feeFor(type: PaymentType, amount: BigDecimal): BigDecimal = when (type) {
    PaymentType.CARD -> amount * BigDecimal("0.02")
    PaymentType.UPI -> BigDecimal.ZERO
    PaymentType.NETBANKING -> BigDecimal("5.00")
}`;

export const OCP_GOOD = `// A new provider is a new class. Nothing existing is touched.
interface PaymentProcessor {
    val type: PaymentType
    fun feeFor(amount: BigDecimal): BigDecimal
}

class CardProcessor : PaymentProcessor {
    override val type = PaymentType.CARD
    override fun feeFor(amount: BigDecimal): BigDecimal = amount * BigDecimal("0.02")
}

class PaymentFees(processors: List<PaymentProcessor>) {
    private val byType: Map<PaymentType, PaymentProcessor> = processors.associateBy { it.type }

    fun feeFor(type: PaymentType, amount: BigDecimal): BigDecimal =
        requireNotNull(byType[type]) { "No processor registered for $type" }.feeFor(amount)
}`;

export const OCP_ANALOGY: AnalogyItem[] = [
  { analogy: "a power strip with a standard socket", stands_for: "the PaymentProcessor interface" },
  { analogy: "a new gadget brings a plug that fits", stands_for: "a new payment provider is a new class implementing the interface" },
  { analogy: "nobody rewires the wall", stands_for: "the existing, tested checkout code stays untouched" },
  { analogy: "the alternative is opening the wall and splicing wires into every room for each new gadget", stands_for: "editing the switch in every place that branches on the type" },
];

export const SEALED_CODE = `// A sealed hierarchy is CLOSED on purpose: adding a state breaks compilation
// at every \`when\`, which is exactly the reminder you want.
sealed interface PaymentResult {
    data class Captured(val transactionId: String) : PaymentResult
    data class Declined(val reason: String) : PaymentResult
    data object Pending : PaymentResult
}

fun message(result: PaymentResult): String = when (result) {
    is PaymentResult.Captured -> "Paid, reference \${result.transactionId}"
    is PaymentResult.Declined -> "Declined: \${result.reason}"
    PaymentResult.Pending -> "Awaiting confirmation"
}   // no \`else\`: the compiler enforces completeness`;

export const LSP_BAD = `interface OrderRepository {
    /** Persists the order and returns the stored instance. */
    fun save(order: Order): Order
}

// Strengthens the precondition: now there must ALSO be an authenticated user.
class AuditedOrderRepository(private val delegate: OrderRepository) : OrderRepository {
    override fun save(order: Order): Order {
        val actor = checkNotNull(SecurityContext.currentUser) { "No authenticated user" }
        return delegate.save(order.withAuditor(actor))
    }
}`;

export const LSP_GOOD = `// The dependency is explicit in the type, so a caller can't get it wrong.
interface OrderRepository {
    fun save(order: Order, auditor: Auditor): Order
}`;

export const LSP_ANALOGY: AnalogyItem[] = [
  { analogy: "a hire-car firm promises “any car on the lot works for your trip”", stands_for: "the base type’s contract" },
  { analogy: "handing you a car that only starts with a key card you never received", stands_for: "a subtype with a strengthened precondition" },
  { analogy: "it still looks like a car", stands_for: "the signature is identical, so it compiles" },
  { analogy: "every customer who rented on the old promise is stranded", stands_for: "every caller written against the parent" },
  { analogy: "except the one customer who happened to hold a key card", stands_for: "the request-thread tests that passed" },
];

export const LSP_RULES: DataTableRow[] = [
  row("pre", "Don’t strengthen preconditions", "Don’t demand more than the parent did"),
  row("post", "Don’t weaken postconditions", "Don’t promise less than the parent did"),
  row("inv", "Preserve invariants", "Whatever the parent guarantees always holds, the child keeps holding"),
  row("exc", "Don’t throw new exception types", "The caller was never told about them"),
];

export const JDK_CODE = `val fixed = java.util.Arrays.asList(1, 2, 3)
fixed.add(4)     // compiles fine, throws UnsupportedOperationException at runtime`;

export const ISP_BAD = `// A fat interface. Every implementation must handle everything.
interface PaymentGateway {
    fun charge(amount: BigDecimal, token: String): PaymentResult
    fun refund(transactionId: String, amount: BigDecimal): PaymentResult
    fun tokenize(cardNumber: String): String
    fun startSubscription(planId: String, token: String): String
    fun cancelSubscription(subscriptionId: String)
    fun payout(vendorId: String, amount: BigDecimal): PaymentResult
}

// A payout-only provider is now forced to lie about four capabilities.
class VendorPayoutGateway : PaymentGateway {
    override fun payout(vendorId: String, amount: BigDecimal): PaymentResult = TODO()

    override fun charge(amount: BigDecimal, token: String) = throw UnsupportedOperationException()
    override fun refund(transactionId: String, amount: BigDecimal) = throw UnsupportedOperationException()
    // ...and so on
}`;

export const ISP_GOOD = `// Role interfaces: each client depends only on what it uses.
interface Charging {
    fun charge(amount: BigDecimal, token: String): PaymentResult
}

interface Refunding {
    fun refund(transactionId: String, amount: BigDecimal): PaymentResult
}

interface Payouts {
    fun payout(vendorId: String, amount: BigDecimal): PaymentResult
}

// A provider implements exactly what it can do, and composes when it does more.
class VendorPayoutGateway : Payouts { /* ... */ }
class StripeGateway : Charging, Refunding { /* ... */ }`;

export const ISP_ANALOGY: AnalogyItem[] = [
  { analogy: "a job description listing “must fly a plane, perform surgery and audit accounts”", stands_for: "a fat interface" },
  { analogy: "every candidate is forced to claim all three and will fail at two", stands_for: "implementations throwing on methods they can’t support" },
  { analogy: "three separate job descriptions", stands_for: "role interfaces" },
  { analogy: "one person who genuinely does two of the jobs", stands_for: "a class implementing several small interfaces" },
];

export const DIP_BAD = `// Business policy depends on a vendor SDK.
class OrderService(private val sendGrid: SendGridClient) {
    fun place(order: Order) {
        // ...
        sendGrid.sendTemplate(templateId = "order-confirm", to = order.email)
    }
}`;

export const DIP_GOOD = `// The domain declares the port it needs, in its own vocabulary.
interface OrderNotifier {
    fun orderConfirmed(order: Order)
}

class OrderService(private val notifier: OrderNotifier) {
    fun place(order: Order) {
        // ...
        notifier.orderConfirmed(order)
    }
}

// The adapter lives in infrastructure and depends INWARD on the domain's interface.
class SendGridOrderNotifier(private val sendGrid: SendGridClient) : OrderNotifier {
    override fun orderConfirmed(order: Order) =
        sendGrid.sendTemplate(templateId = "order-confirm", to = order.email)
}`;

export const DIP_ARROWS = `Not inverted:  OrderService → EmailSender (interface defined in the email package)
Inverted:      OrderService → OrderNotifier (interface defined in the DOMAIN)
                                    ↑
                              SendGridOrderNotifier implements it`;

export const DIP_ANALOGY: AnalogyItem[] = [
  { analogy: "writing your house rules around one specific cleaner’s habits", stands_for: "importing the vendor SDK into business code" },
  { analogy: "when they leave, you rewrite the rules", stands_for: "a vendor swap edits business code" },
  { analogy: "writing the job spec yourself: “kitchen cleaned nightly, recycling out on Tuesdays”", stands_for: "an interface the domain owns" },
  { analogy: "each cleaner conforms to your spec", stands_for: "the adapter implements the domain’s port" },
  { analogy: "the spec is in your vocabulary, not theirs", stands_for: "the vendor’s concepts don’t leak into the domain" },
];

export const DI_VS_DIP: DataTableRow[] = [
  row("di", <strong key="d">Dependency injection</strong>, "A mechanism: passing a collaborator in rather than constructing it"),
  row("dip", <strong key="p">DIP</strong>, "A direction: which module owns the abstraction, and which way the arrow points"),
];

export const FUNCTION_PORT = `// A one-method port often doesn't need to be an interface at all.
class OrderService(private val onConfirmed: (Order) -> Unit)`;

export const MISLEADS: DataTableRow[] = [
  row("iface", "An interface for every class", "Indirection with no benefit. Add the interface when a second implementation or a test seam genuinely needs it"),
  row("srp", "SRP read as “one method per class”", "Produces anemic classes and pushes the real logic into services. SRP is about actors, not method counts"),
  row("ocp", "OCP read as “never edit code”", "Editing a when over a fixed variant set is fine, often better"),
  row("dip", "DIP read as “always inject an interface”", "If the dependency is stable and owned by you (a value object, a pure function), depending on it directly is correct"),
  row("layers", "Layers added for symmetry", "A DTO that maps 1:1 to an entity, wrapped in a service that only delegates to a repository, is three files doing one file’s work"),
];

export const EXTRACT_OPTIONS = ["Extract an interface", "Depend directly"];
export const EXTRACT_ROWS: DecisionRow[] = [
  {
    question: "Is there a second implementation today?",
    answers: { "Extract an interface": "Yes", "Depend directly": "No, and none is planned" },
    examples: { "Extract an interface": "Card and UPI processors both exist", "Depend directly": "A single PriceCalculator used everywhere" },
  },
  {
    question: "Does it cross a boundary you don’t control?",
    answers: { "Extract an interface": "Yes", "Depend directly": "No, it’s your own domain code" },
    examples: { "Extract an interface": "A payment vendor, an email provider, a queue", "Depend directly": "A value object, a pure calculation" },
  },
  {
    question: "Does testing need to replace it?",
    answers: { "Extract an interface": "Yes", "Depend directly": "No, it’s deterministic and fast" },
    examples: { "Extract an interface": "Anything doing I/O, time or randomness", "Depend directly": "A formatter" },
  },
  {
    question: "Would you have to guess the interface?",
    answers: { "Extract an interface": "No, usage is known", "Depend directly": "Yes, you’d be inventing it" },
    examples: { "Extract an interface": "Two providers already show the shape", "Depend directly": "Speculative “future flexibility”" },
  },
];

export const OCP_TOOL_OPTIONS = ["Interface", "sealed + when"];
export const OCP_TOOL_ROWS: DecisionRow[] = [
  {
    question: "Do new variants get added over time?",
    answers: { Interface: "Yes", "sealed + when": "No, the set is fixed by the domain" },
    examples: { Interface: "Payment providers, export formats, notification channels", "sealed + when": "Payment result states; HTTP method" },
  },
  {
    question: "Do new operations get added over time?",
    answers: { Interface: "No, the operation set is stable", "sealed + when": "Yes, frequently" },
    examples: { Interface: "feeFor, charge", "sealed + when": "Rendering, serialising, logging, metrics for each state" },
  },
  {
    question: "Do you want the compiler to find every call site when the set changes?",
    answers: { Interface: "No", "sealed + when": "Yes" },
    examples: { Interface: "Plugins added independently", "sealed + when": "Adding a Refunded state and needing every when to fail loudly" },
  },
  {
    question: "Are variants defined outside your module?",
    answers: { Interface: "Yes", "sealed + when": "No" },
    examples: { Interface: "A plugin SPI", "sealed + when": "Your own domain states" },
  },
];

export const SRP_OPTIONS = ["Split", "Leave it"];
export const SRP_ROWS: DecisionRow[] = [
  {
    question: "Do different teams or actors request changes to different parts?",
    answers: { Split: "Yes", "Leave it": "No, one owner" },
    examples: { Split: "Finance owns tax rules, design owns the PDF", "Leave it": "A cohesive validator" },
  },
  {
    question: "Do the parts change at different times?",
    answers: { Split: "Yes", "Leave it": "No, they always change together" },
    examples: { Split: "Email copy weekly, order rules yearly", "Leave it": "Parsing plus validating one format" },
  },
  {
    question: "Does the class need unrelated dependencies?",
    answers: { Split: "Yes: a PDF library and an SMTP client", "Leave it": "No" },
    examples: { Split: "A “do everything” service", "Leave it": "A single-purpose mapper" },
  },
  {
    question: "Is the file hard to navigate or a merge-conflict hotspot?",
    answers: { Split: "Yes", "Leave it": "No" },
    examples: { Split: "A 2,000-line service", "Leave it": "A 60-line class" },
  },
];

export const MISTAKES: Pitfall[] = [
  { mistake: "SRP as “one thing per class”", consequence: "A blizzard of tiny classes; logic scattered and harder to follow than before." },
  { mistake: "Splitting by noun instead of by reason to change", consequence: "Anemic model; the same actors still touch every class." },
  { mistake: "Interfaces with one implementation, added “for flexibility”", consequence: "Indirection cost, and usually the wrong abstraction because it was guessed." },
  { mistake: "Inheriting to reuse code", consequence: "Eventual LSP break when the subtype isn’t really substitutable." },
  { mistake: "A subclass throwing UnsupportedOperationException", consequence: "An LSP violation, usually caused by an ISP violation upstream." },
  { mistake: "Fat interfaces", consequence: "Implementations forced to fake capabilities; test doubles bloat." },
  { mistake: "Splitting interfaces per implementation", consequence: "Misses the point: split by what callers use." },
  { mistake: "Defining the port in the provider’s package", consequence: "Not inversion, just indirection: the arrow still points at the detail." },
  { mistake: "Confusing DI with DIP", consequence: "Injecting a concrete class through a constructor and calling it “inverted”." },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>All five principles answer one question: when the requirements change, how many places do I edit? If the code never changed, SOLID would be worthless.</>,
  <>
    <strong>SRP:</strong> one reason to change means answerable to one actor, not “does one thing”. Splitting doesn’t shrink the number of edits; it stops teams colliding and
    stops unasked-about code being put at risk.
  </>,
  <>
    <strong>OCP:</strong> add behaviour by adding code, on the axes that actually vary. A <code>when</code> over a fixed set is fine, and a sealed type is closed on purpose.
  </>,
  <>
    <strong>LSP</strong> is about behavioural contracts the compiler can’t see: don’t demand more, promise less or throw new things. Put requirements in the type.
  </>,
  <>
    <strong>ISP:</strong> shape interfaces by what callers use. A fat interface recompiles every client for a method it never calls, and it causes LSP violations.
  </>,
  <>
    <strong>DIP:</strong> the domain owns the interface, and the adapter points inward. It is a direction, not a mechanism: injecting a concrete class is DI without DIP.
  </>,
  <>Add an abstraction when you have evidence the axis varies. An interface with one implementation is cost, not flexibility.</>,
];
