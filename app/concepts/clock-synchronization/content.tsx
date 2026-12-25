/** Text and data for the Clock Synchronization page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const SKEW_BREAKS: Term[] = [
  {
    term: "Last-write-wins loses the later write",
    detail:
      "A store that keeps the value with the highest timestamp (Cassandra cells, many caches) keeps the wrong one when the later writer’s clock runs behind. Both writes were acknowledged; one silently disappears.",
  },
  {
    term: "Leases and lock expiry",
    detail:
      "A lock held “for 10 s” means 10 s on each machine’s clock. If the holder’s clock runs slow, or the lock service’s runs fast, two clients believe they hold it at once.",
  },
  {
    term: "Certificates and tokens",
    detail:
      "TLS certificates, JWTs (exp, nbf) and signed URLs carry validity times. A client whose clock is minutes off rejects valid certificates as “not yet valid” or accepts expired tokens; TOTP codes fail outright.",
  },
  {
    term: "Log ordering",
    detail:
      "Merging logs from several machines by timestamp puts the effect before the cause when one clock is ahead, which is exactly when you are debugging an incident.",
  },
  {
    term: "TTLs and caches",
    detail: "An entry that expires at an absolute time lives longer or shorter on each node depending on its clock, so replicas disagree about whether it exists.",
  },
];

export const CLOCK_KINDS: Term[] = [
  {
    term: "Wall clock (time of day)",
    detail:
      "CLOCK_REALTIME on Linux, System.currentTimeMillis() and Instant.now() on the JVM. Comparable across machines, roughly, because NTP steers it to UTC, which is also why it can jump: a step moves it forward or backward at once.",
  },
  {
    term: "Monotonic clock",
    detail:
      "CLOCK_MONOTONIC, System.nanoTime(), Kotlin’s TimeSource.Monotonic. Never jumps, so it is the clock for durations and timeouts, but its value is meaningless on another machine (and on Linux it is still slewed by NTP and stops while the machine is suspended).",
  },
];

export const PHONE_ANALOGY: AnalogyItem[] = [
  { analogy: "you phone the speaking clock and glance at your watch as you dial", stands_for: "t1, read on the client’s clock" },
  { analogy: "the announcer notes the time when the call connects", stands_for: "t2, the server’s receive stamp" },
  { analogy: "and again as the announcer starts reading it out", stands_for: "t3, the server’s transmit stamp" },
  { analogy: "you glance at your watch when you hear it", stands_for: "t4, back on the client’s clock" },
  { analogy: "you know how long the whole call took, but not whether the line was slower one way", stands_for: "the round-trip delay δ is measurable; the split between the two directions is not" },
  { analogy: "so you assume half each way, and are wrong by half the difference if the line was lopsided", stands_for: "NTP’s error of (out − back) / 2, always within ±δ/2" },
];

export const NTP_PARTS: Term[] = [
  {
    term: "Strata",
    detail:
      "Distance from a reference clock. Stratum 1 servers are wired to one (GPS, an atomic clock, a radio signal); a server synced to stratum 1 is stratum 2, and so on up to 15. Stratum 16 means unsynchronized (RFC 5905).",
  },
  {
    term: "Clock filter",
    detail:
      "Each server’s last eight samples are kept and the one with the lowest delay wins, because a short round trip leaves the least room for asymmetry (its ±δ/2 is smallest).",
  },
  {
    term: "Selection and clustering",
    detail:
      "With several servers, each sample gives an interval θ ± (its error bound). The select algorithm, derived from Marzullo’s, keeps the servers whose intervals overlap (the truechimers) and throws out the falsetickers; the survivors are clustered and combined. This is why you configure at least four servers: one liar among three can leave a tie.",
  },
  {
    term: "Discipline: slew or step",
    detail:
      "A small offset is slewed: the clock is run slightly fast or slow, at most 500 ppm (0.5 ms per second) under ntpd, so time never jumps. An offset above the step threshold (128 ms by default in ntpd, once it persists) is stepped: the clock is set at once, which can move it backwards.",
  },
  {
    term: "Poll interval",
    detail:
      "How often each server is asked: 2^poll seconds, 64 s to 1024 s by default in both ntpd and chrony, lengthened as the clock settles. The longer the interval, the further the clock drifts between corrections, which is why NTP also estimates and corrects the oscillator’s frequency.",
  },
];

export const CRISTIAN_CODE = `// Cristian (1989): ask one server, assume the reply took half the round trip
val sent = TimeSource.Monotonic.markNow()
val serverTime: Instant = timeServer.now()        // stamped somewhere inside the round trip
val rtt = sent.elapsedNow()
val estimate = serverTime + (rtt / 2).toJavaDuration()
// Error: up to ±(rtt/2 − minimum one-way delay), and you can't tell which way`;

export const MONOTONIC_CODE = `// Durations: the monotonic clock. An NTP step can't make this negative.
val mark = TimeSource.Monotonic.markNow()
callDownstream()
val took: Duration = mark.elapsedNow()

// Wrong: the wall clock can be stepped (or a VM resumed) between the two reads
val start = System.currentTimeMillis()
callDownstream()
val tookMs = System.currentTimeMillis() - start   // can be negative or minutes long`;

export const COMMIT_WAIT_CODE = `// Spanner-style commit wait over a bounded-uncertainty clock (illustrative API)
data class TimeInterval(val earliest: Instant, val latest: Instant)

fun commit(write: Write, trueTime: () -> TimeInterval) {
    val s = trueTime().latest               // a timestamp no one can have passed yet
    log.append(write, s)                    // replicate through Paxos while we wait
    while (trueTime().earliest <= s) {      // until s is certainly in the past everywhere
        Thread.sleep(1)
    }
    acknowledge(write, s)                   // now any later transaction gets a larger timestamp
}`;

export const SUCCESSOR_ROWS: DataTableRow[] = [
  row("cristian", <strong key="n">Cristian (1989)</strong>, "Client sets its clock to the server’s time plus half the round trip.", "Assumes symmetric delay; one server is a single point of failure and of lies."),
  row("berkeley", <strong key="n">Berkeley (TEMPO, 4.3BSD)</strong>, "A master polls everyone, averages the clocks it trusts, and sends each machine its correction.", "No reference: the group agrees with itself, not with UTC. One master, one LAN."),
  row("ntp", <strong key="n">NTP (v4: RFC 5905, 2010)</strong>, "Four timestamps per exchange, many servers in a hierarchy, filtering, selection, slewing.", "Software timestamps and asymmetric internet paths: milliseconds, not microseconds."),
  row("ptp", <strong key="n">PTP (IEEE 1588)</strong>, "The same exchange stamped in the network card, with switches correcting for their own delay.", "Needs PTP-aware hardware end to end; still no guarantee of how wrong a clock is right now."),
  row("bounded", <strong key="n">Bounded uncertainty (TrueTime, ClockBound)</strong>, "Expose the error: now() returns an interval guaranteed to contain true time.", "Correctness costs waiting out the interval; still physical time, so there is never one shared “now”."),
];

export const DECIDE_OPTIONS = ["NTP (chrony/ntpd)", "PTP", "Bounded uncertainty (TrueTime / ClockBound)", "Don’t rely on clocks"];

const N = DECIDE_OPTIONS[0];
const P = DECIDE_OPTIONS[1];
const B = DECIDE_OPTIONS[2];
const L = DECIDE_OPTIONS[3];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How close must clocks be?",
    answers: {
      [N]: "Milliseconds are fine (a few ms on a LAN, tens over the internet).",
      [P]: "Sub-microsecond to a few microseconds.",
      [B]: "Any accuracy, as long as you know the worst case at every instant.",
      [L]: "Not at all: only the order of related events matters.",
    },
    examples: {
      [N]: "Web servers stamping access logs and checking TLS certificates.",
      [P]: "A trading venue timestamping orders under MiFID II, or a 5G base station.",
      [B]: "A global database promising that a transaction committed after another gets a larger timestamp.",
      [L]: "A shopping cart replicated across regions that must merge concurrent edits.",
    },
  },
  {
    question: "Do you control the network hardware?",
    answers: {
      [N]: "No: works over any IP path, even the public internet.",
      [P]: "Yes: NICs with hardware timestamping and PTP-aware switches on every hop.",
      [B]: "The provider does: you consume its service and its error bound.",
      [L]: "Irrelevant: counters travel in your own messages.",
    },
    examples: {
      [N]: "A laptop fleet syncing to pool.ntp.org or a corporate server.",
      [P]: "A broadcaster’s studio network where every switch is a boundary clock.",
      [B]: "An app on EC2 reading ClockBound’s interval from the instance’s PTP hardware clock.",
      [L]: "A mobile app syncing notes peer to peer through any relay.",
    },
  },
  {
    question: "Cloud or on-prem?",
    answers: {
      [N]: "Either: every cloud offers a local NTP endpoint.",
      [P]: "On-prem, or cloud instances that expose a PTP hardware clock.",
      [B]: "A provider that publishes an error bound (Google’s TrueTime is internal to Spanner; AWS exposes ClockBound).",
      [L]: "Either: nothing to provision.",
    },
    examples: {
      [N]: "VMs on any cloud pointed at the provider’s link-local time server.",
      [P]: "A telecom operator’s own data centre with GPS-fed grandmasters.",
      [B]: "Cloud Spanner, or a self-built database on EC2 using ClockBound.",
      [L]: "A Riak or Dynamo-style store tracking versions with vector clocks.",
    },
  },
  {
    question: "Does correctness depend on time, or only convenience?",
    answers: {
      [N]: "Convenience: a few ms of disagreement is harmless.",
      [P]: "Measurement: the timestamps are the product, not a safety check.",
      [B]: "Correctness, and you are willing to wait out the uncertainty.",
      [L]: "Correctness, and you would rather not trust time at all.",
    },
    examples: {
      [N]: "Dashboards and log search; a cron job that may run a second late.",
      [P]: "Measuring one-way latency between two data centres to the microsecond.",
      [B]: "Externally consistent reads in Spanner, paid for with commit wait.",
      [L]: "A lock guarded by fencing tokens, so a paused holder’s late write is rejected.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Measuring durations with the wall clock",
    consequence: "A step (NTP, an operator, a VM resume) makes end − start negative or minutes long: spurious timeouts, wrong latency metrics. Use System.nanoTime or TimeSource.Monotonic.",
  },
  {
    mistake: "Assuming synced clocks are equal",
    consequence: "“Synchronized” means within some error, never zero: NTP’s own estimate can be off by up to half the round trip. Design for a stated maximum offset, as CockroachDB does with its default 500 ms.",
  },
  {
    mistake: "A TTL lock with no fencing token",
    consequence: "The lease is measured on clocks that drift, and the holder can pause past it. Two holders then write. Make the storage reject writes with an old token.",
  },
  {
    mistake: "Letting production clocks step",
    consequence: "Time going backwards breaks ordering, rate limiters and anything that assumed now() only grows. Step once at boot, then slew; alert on large offsets instead of jumping.",
  },
  {
    mistake: "Ignoring a VM after suspend, migration or snapshot restore",
    consequence: "The guest clock can be seconds to hours off until the daemon notices, and chrony or ntpd may refuse to step it with a no-step configuration. Re-sync on resume and check the offset before serving.",
  },
  {
    mistake: "Trusting a single NTP server",
    consequence: "One wrong or hijacked server sets every client wrong, and with two you can’t tell which is lying. Configure at least four sources (or a pool) so selection can outvote a falseticker, and use NTS where offered.",
  },
  {
    mistake: "Mixing smeared and unsmeared time sources",
    consequence: "During a leap smear the two disagree by up to half a second or more, and the selection algorithm sees falsetickers. Use one kind everywhere.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    Every clock drifts: quartz is typically tens of parts per million off (under 100 ppm), so an unsynced machine wanders by about a second a day or more. Synchronization keeps the
    error small; it never makes it zero.
  </>,
  <>
    NTP’s four timestamps give the offset <strong>θ = ((t2 − t1) + (t3 − t4)) / 2</strong> and the delay <strong>δ = (t4 − t1) − (t3 − t2)</strong>.
    Uneven paths bias θ by (out − back) / 2, always within ±δ/2, and no timestamp can reveal it.
  </>,
  <>
    Each successor fixed its predecessor’s limit: Cristian trusted one server and symmetric delay; Berkeley had no reference; NTP added a
    hierarchy and outvoting but is limited by software stamps; PTP stamps in hardware; TrueTime and ClockBound admit the remaining error as an
    interval.
  </>,
  <>
    Measure durations with a monotonic clock. Slew in production, step only at boot, and never trust a single time source.
  </>,
  <>
    Leap seconds were stepped by most systems and smeared by the big clouds; the CGPM has ended them, with continuous UTC from 20 May 2027. Never mix smeared and unsmeared servers.
  </>,
  <>
    Physical sync only ever gives bounded uncertainty, never a shared “now”. When correctness needs order, use logical clocks or fencing
    tokens; when it needs real time, wait out the bound.
  </>,
];
