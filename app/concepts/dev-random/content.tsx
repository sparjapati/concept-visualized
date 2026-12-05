/** Text and data for the /dev/random page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const SOURCES: DataTableRow[] = [
  row("irq", "Interrupt timings", "The exact nanosecond a device raises an IRQ"),
  row("disk", "Disk and network jitter", "Mechanical and scheduling variance"),
  row("kbd", "Keyboard and mouse timing", "Human input intervals (absent on servers)"),
  row("rdseed", <code key="c">RDSEED</code>, "An on-die hardware noise source on modern CPUs"),
];

export const BAKERY_ANALOGY: AnalogyItem[] = [
  { analogy: "the bakery can’t invent unrepeatable patterns from its recipe book", stands_for: "software is deterministic" },
  { analogy: "so it measures oven temperature drift and the gap before the next customer walks in", stands_for: "entropy from hardware timing" },
  { analogy: "it mixes those measurements once into a starter culture", stands_for: "seeding the CSPRNG" },
  { analogy: "and bakes unlimited unique loaves from that starter, never handing out the measurements themselves", stands_for: "stream-cipher output" },
  { analogy: "asking “have we run out of temperature readings?” is the wrong question", stands_for: "entropy isn’t consumed per read" },
  { analogy: "a bakery that opened this morning with no readings yet has a starter that isn’t really random", stands_for: "an unseeded CSPRNG at early boot, the one genuine danger" },
];

export const BELIEFS: DataTableRow[] = [
  row("random", <code key="c">/dev/random</code>, "“True randomness”, blocks when entropy is low", "Blocks only before the CSPRNG is seeded at boot"),
  row("urandom", <code key="c">/dev/urandom</code>, "“Weaker, pseudo-random”", "Identical output once seeded; its only flaw is answering before seeding"),
  row("entropy", "Entropy", "Consumed by each read", "Needed once, to seed. Not consumed afterwards"),
];

export const APIS: DataTableRow[] = [
  row("getrandom", <code key="c">getrandom(2)</code>, "Blocks until seeded, then never. No file descriptor", "The modern default: correct by construction"),
  row("urandom", <code key="c">/dev/urandom</code>, "Never blocks, including before seeding", "Fine after boot; risky in early-boot or embedded code"),
  row("random", <code key="c">/dev/random</code>, "Blocks until seeded, then behaves like urandom", "No longer meaningfully different; kept for compatibility"),
];

export const JVM_APIS: DataTableRow[] = [
  row("default", <code key="c">SecureRandom()</code>, <code key="p">NativePRNG</code>, <>Reads <code>/dev/urandom</code> for output: never blocks</>),
  row("strong", <code key="c">SecureRandom.getInstanceStrong()</code>, <code key="p">NativePRNGBlocking</code>, <>Reads <code>/dev/random</code>: can block at early boot</>),
];

export const TOKEN_CODE = `import java.security.SecureRandom
import java.util.Base64
import kotlin.random.Random

// Not secure: a fast seedable PRNG, predictable from a handful of outputs.
val insecure = Random.nextBytes(32)

// Seeded from the kernel CSPRNG. Thread-safe, so share one instance.
private val secureRandom = SecureRandom()

/** A 256-bit URL-safe token for session IDs, password-reset links and API keys. */
fun newToken(): String {
    val bytes = ByteArray(32)
    secureRandom.nextBytes(bytes)
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
}`;

export const INSPECT_CODE = `cat /proc/sys/kernel/random/entropy_avail    # 256 once initialised on 5.18+, and it stays there
head -c 32 /dev/urandom | xxd                # 32 raw random bytes
head -c 32 /dev/urandom | base64             # ...as a token`;

export const SECURE = "SecureRandom / getrandom";
export const PLAIN = "Plain PRNG";
export const OPTIONS = [SECURE, PLAIN];

export const ROWS: DecisionRow[] = [
  {
    question: "Would an attacker gain anything by predicting this value?",
    answers: { [SECURE]: "Yes", [PLAIN]: "No" },
    examples: { [SECURE]: "A session token, password-reset link, API key, CSRF token, IV", [PLAIN]: "Retry jitter, a shuffled carousel, a sampled trace" },
  },
  {
    question: "Does it need to be reproducible from a seed?",
    answers: { [SECURE]: "No: never seed a CSPRNG yourself", [PLAIN]: "Yes" },
    examples: { [SECURE]: "Key material", [PLAIN]: "A simulation or test that must replay identically" },
  },
  {
    question: "Is it generated at high volume in a hot loop?",
    answers: { [SECURE]: "Still yes: CSPRNG output is fast", [PLAIN]: "Only if unpredictability is irrelevant" },
    examples: { [SECURE]: "Millions of request IDs", [PLAIN]: "Load-test payload padding" },
  },
  {
    question: "Is this running in very early boot or on an embedded device?",
    answers: { [SECURE]: "Yes, and use blocking getrandom, not urandom", [PLAIN]: "Not applicable" },
    examples: { [SECURE]: "A router generating its first SSH host key", [PLAIN]: "No cryptographic use at all" },
  },
];

export const MISTAKES = [
  <>
    <strong>
      Using <code>/dev/random</code> “because it’s more secure”.
    </strong>{" "}
    Needless blocking on a freshly-booted VM, for output identical to urandom once seeded.
  </>,
  <>
    <strong>
      Alerting on low <code>entropy_avail</code>.
    </strong>{" "}
    A meaningless metric on modern kernels.
  </>,
  <>
    <strong>
      Using <code>kotlin.random.Random</code> or <code>java.util.Random</code> for tokens.
    </strong>{" "}
    Predictable session IDs and reset links: a real, exploitable vulnerability.
  </>,
  <>
    <strong>
      Calling <code>getInstanceStrong()</code> for ordinary tokens.
    </strong>{" "}
    Startup hangs; it’s meant for long-lived key seeds.
  </>,
  <>
    <strong>Seeding a SecureRandom with the clock.</strong> The generator becomes a function of a tiny, guessable seed space.
  </>,
  <>
    <strong>
      Constructing a <code>SecureRandom</code> per request.
    </strong>{" "}
    Wasteful; it’s thread-safe, so share one.
  </>,
  <>
    <strong>Generating keys on an embedded device’s first boot.</strong> No entropy exists yet: the <em>Ps and Qs</em> failure.
  </>,
  <>
    <strong>Cloning a VM image after first boot.</strong> Clones can resume with identical RNG state, unless the kernel (5.18+) is told of the clone through <code>vmgenid</code>.
  </>,
  <>
    <strong>Assuming containers need their own entropy.</strong> They share the host kernel’s CSPRNG.
  </>,
];

export const TAKEAWAYS = [
  <>
    <strong>
      <code>/dev/random</code> is a device file, not a file:
    </strong>{" "}
    reading it invokes the kernel’s CSPRNG.
  </>,
  <>
    <strong>Entropy seeds the generator once; it isn’t consumed per read.</strong> The depletion model behind the old advice was wrong.
  </>,
  <>
    <strong>Since Linux 5.6, <code>/dev/random</code> blocks only until seeded.</strong> After that it and <code>/dev/urandom</code> are the same thing.
  </>,
  <>
    <strong>The only real danger is reading before the CSPRNG is seeded:</strong> early boot, embedded first-boot key generation, cloned VMs.
  </>,
  <>
    <strong>
      <code>getrandom(2)</code> is the modern correct API:
    </strong>{" "}
    waits when it must, never afterwards.
  </>,
  <>
    <strong>On the JVM, <code>new SecureRandom()</code> is the right default;</strong> <code>getInstanceStrong()</code> can block at startup, and <code>kotlin.random.Random</code> is one import away from a vulnerability.
  </>,
];
