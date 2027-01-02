import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { ClockSyncSim } from "@/components/sims/clock-sync/clock-sync-sim";
import { BerkeleyRoundCard, CommitWaitCard, LeapSmearCard } from "@/components/sims/clock-sync/extras";
import { ShowPreset } from "@/components/sims/clock-sync/show-preset";
import { ClockSyncProvider } from "@/components/sims/clock-sync/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  CLOCK_KINDS,
  COMMIT_WAIT_CODE,
  CRISTIAN_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  MONOTONIC_CODE,
  NTP_PARTS,
  PHONE_ANALOGY,
  PITFALLS,
  SKEW_BREAKS,
  SUCCESSOR_ROWS,
  TAKEAWAYS,
} from "./content";

const SLUG = "clock-synchronization";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function ClockSynchronizationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ClockSyncProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ClockSyncSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="Every machine keeps its own time">
              <p>
                A computer’s clock is a quartz crystal counting oscillations. No two crystals run at exactly the same rate, and each one’s
                rate shifts with temperature and age. The error is quoted in <strong>parts per million (ppm)</strong>: 1 ppm is 1 µs per
                second, about 86 ms a day. The chrony FAQ puts a typical computer clock’s drift below 100 ppm, with much larger drifts possible in
                some virtual machines; RFC 5905 takes 15 ppm (about 1.3 s a day) as a typical tolerance, and Spanner conservatively applies
                200 ppm. Even at 15 ppm, an unsynced server is off by more than a second after a day.
              </p>
              <p>The difference between two clocks at one instant is their <strong>offset</strong> (or skew). It matters wherever a timestamp from one machine is compared with another’s:</p>
              <TermList items={SKEW_BREAKS} />
              <SubHeading>Two clocks in every machine</SubHeading>
              <TermList items={CLOCK_KINDS} />
              <p>
                This page is about the physical clocks: how machines pull their wall clocks towards a shared reference, and how close they get.
                Why event order shouldn’t come from wall clocks at all is on{" "}
                <Link href="/concepts/gossip-heartbeats-clocks/#wall-clocks" className={link}>
                  gossip, heartbeats and logical clocks
                </Link>
                .
              </p>
            </Section>

            <Section id="cristian" title="Cristian’s algorithm: ask a server, halve the round trip">
              <p>
                The obvious fix is to ask a machine with a good clock. But the answer is stale by the time it arrives, so Flaviu Cristian’s{" "}
                <em>Probabilistic clock synchronization</em> (Distributed Computing, 1989) measures the round trip and assumes the reply took half
                of it: set the clock to the server’s time plus RTT / 2.
              </p>
              <CodeBlock language="kotlin" caption="Cristian’s estimate (illustrative timeServer API)" code={CRISTIAN_CODE} />
              <p>
                <strong>Its limits.</strong> The halving is a guess: if the request crawled and the reply flew, the estimate is off by half the
                difference, and nothing in the exchange reveals it. The error is bounded only by the round trip (±(RTT/2 − the minimum one-way
                delay)), so Cristian retries until it gets a short one. And there is one server: if it is wrong, down or lying, every client
                follows it. The main sim’s exchange has the same blind spot; NTP keeps it, and adds what Cristian lacked.
              </p>
              <Row>
                <ShowPreset preset="slowUplink">Show me: a slow uplink biases the answer</ShowPreset>
              </Row>
            </Section>

            <Section id="berkeley" title="Berkeley: agree with each other instead" collapsible>
              <p>
                Gusella and Zatti’s TEMPO, the time daemon of Berkeley UNIX 4.3BSD (IEEE Transactions on Software Engineering, 1989), dropped
                the idea of one authoritative server. A <strong>master</strong> polls every machine, estimates each clock’s offset from its own
                (correcting for the round trip, as Cristian did), averages the clocks that agree with each other, ignoring outliers, and sends
                every machine the correction it should apply, which TEMPO carries out by speeding up or slowing down the clock. A clock counts as
                faulty, and is left out of the average, when it is too far from the majority. Sending a correction, not a time, means the
                message’s own delay no longer matters. The master is elected, so another machine takes over if it fails.
              </p>
              <BerkeleyRoundCard />
              <p>
                <strong>Its limits.</strong> There is no reference clock, so the group agrees with itself, not with UTC: if most clocks run fast,
                the average runs fast too, and two separate groups drift apart. It was built for one LAN with one master at a time, and it can’t say how far from real time anyone is. That is fine for <code>make</code> on shared files, not for
                anything that talks to the rest of the world.
              </p>
            </Section>

            <Section id="ntp" title="NTP: four timestamps, many servers, gentle corrections">
              <p>
                The Network Time Protocol (David Mills; version 4 is RFC 5905, June 2010) keeps Cristian’s request and reply but stamps both ends
                on both clocks, follows a hierarchy back to real reference clocks, and outvotes bad servers. One exchange gives four timestamps,
                as the sim shows:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>t1</strong>: the client sends, read on the client’s clock; <strong>t2</strong>: the server receives, on its clock;{" "}
                    <strong>t3</strong>: the server replies; <strong>t4</strong>: the client receives, on its clock.
                  </>,
                  <>
                    <strong>Offset θ = ((t2 − t1) + (t3 − t4)) / 2</strong>: what to add to the client’s clock.
                  </>,
                  <>
                    <strong>Delay δ = (t4 − t1) − (t3 − t2)</strong>: the round trip, minus the time the server held the request.
                  </>,
                ]}
              />
              <Analogy items={PHONE_ANALOGY} />
              <p>
                The sim lets you set each direction’s delay. With equal delays θ is exact. Make them unequal and θ is wrong by exactly{" "}
                <strong>(out − back) / 2</strong>, yet t1 to t4 look no different to the client: the same round trip split another way gives the
                same four numbers. All the client can say is that the error is at most half the round trip, <strong>θ ± δ/2</strong> (Mills states
                the same bound), which is why short round trips are worth more than long ones.
              </p>
              <Row>
                <ShowPreset preset="symmetric">Show me: equal delays, exact</ShowPreset>
                <ShowPreset preset="slowUplink">Show me: slow uplink</ShowPreset>
                <ShowPreset preset="slowDownlink">Show me: slow downlink</ShowPreset>
              </Row>

              <SubHeading>What surrounds one exchange</SubHeading>
              <TermList items={NTP_PARTS} />
              <Row>
                <ShowPreset preset="farOff">Show me: 300 ms off, stepped</ShowPreset>
                <ShowPreset preset="highDriftVm">Show me: a high-drift VM, long polls</ShowPreset>
              </Row>
              <p>
                ntpd and chrony differ in the defaults that matter here. <strong>ntpd</strong> (4.2.8) discards an offset above its 128 ms step threshold as a spike, and steps the clock only if such offsets
                persist past the stepout interval (300 s); below the threshold it slews, and Unix kernels slew at most 0.5 ms per second (500 ppm),
                so correcting 128 ms takes at least 256 s. (RFC 5905’s reference code uses 125 ms and 900 s.) The sim applies the threshold to
                one exchange and skips the waiting.{" "}
                <strong>chrony</strong> (4.6 docs) only slews unless configured to step: a line such as <code>makestep 1.0 3</code>, common in
                distribution configs, lets it step offsets over 1 s during its first three clock updates only, and
                it slews far faster than ntpd (its <code>maxslewrate</code> defaults to 83,333 ppm).
              </p>
              <Callout tone="side">
                <strong>Securing it.</strong> Classic NTP is unauthenticated UDP, so anyone on the path can shift your clock. Network Time Security
                (RFC 8915, September 2020) adds a TLS 1.3 key exchange (NTS-KE) and authenticates every server reply with keys carried in cookies.
                The time itself still travels in the clear, and it proves who sent the time, not that the path was symmetric.
              </Callout>
              <p>
                <strong>Its limits.</strong> Timestamps are taken in software, after interrupts, scheduling and queueing in the kernel, and
                internet paths are often asymmetric (different routes each way, a busy uplink), so expect milliseconds over the internet and
                better on a quiet LAN. The sim’s error never goes away by itself: no amount of filtering detects an asymmetry that is constant.
              </p>
            </Section>

            <Section id="ptp" title="PTP: stamp the packet in hardware" collapsible>
              <p>
                The Precision Time Protocol (IEEE 1588; v2 in 2008, v2.1 in 2019) attacks NTP’s software jitter. A <strong>grandmaster</strong>{" "}
                (chosen by the Best Master Clock Algorithm) sends Sync messages; with hardware timestamping the network card records the instant
                the packet crosses the wire, and a Follow_Up can carry that exact time. Clients send Delay_Req, and the master answers with
                Delay_Resp. The arithmetic is the same four-timestamp formula as NTP, with the same assumption that the path is symmetric.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Transparent clocks</strong>: switches that measure how long each PTP packet waited inside them (its residence time) and
                    add it to a correction field, so queueing no longer looks like asymmetric delay.
                  </>,
                  <>
                    <strong>Boundary clocks</strong>: switches that act as a client upstream and a master downstream, so each hop syncs to its
                    neighbour instead of to a distant grandmaster.
                  </>,
                ]}
              />
              <p>
                With that support on every hop, clocks agree to well under a microsecond. Linux runs it with <code>ptp4l</code> and{" "}
                <code>phc2sys</code> (linuxptp), and chrony can read a PTP hardware clock as a reference.
              </p>
              <p>
                <strong>Its cost and limit.</strong> Every NIC and switch on the path must support it, so it is a property of a network you
                own (trading floors, telecom, broadcast), not something you get over the internet. Cable and transceiver asymmetry still has to
                be calibrated. And like NTP it gives a best estimate, not a statement of how wrong the clock might be right now.
              </p>
            </Section>

            <Section id="bounded-uncertainty" title="Bounded uncertainty: TrueTime and ClockBound">
              <p>
                Every method so far hands the application a single number and hides its error. Google’s Spanner paper (Corbett et al., OSDI
                2012) turns the error into part of the API: <code>TT.now()</code> returns an interval{" "}
                <code>[earliest, latest]</code> guaranteed to contain the true time. Time masters in each data centre have GPS receivers or
                atomic clocks (the paper calls the atomic ones Armageddon masters); a daemon on every machine polls several of them every 30
                seconds and widens its uncertainty ε between polls at an applied drift rate of 200 µs per second, derived from a conservative
                worst case. The paper reports ε as a sawtooth from about 1 to 7 ms, 4 ms most of the time.
              </p>
              <p>
                <strong>Commit wait</strong> turns the interval into a guarantee: a transaction takes the timestamp <code>s = TT.now().latest</code>{" "}
                and is not made visible until <code>TT.now().earliest &gt; s</code>, so any transaction that starts afterwards, anywhere, gets a
                larger timestamp. The paper puts the expected wait at no less than 2ε̄, which is why Google spent money on GPS and atomic clocks: a smaller ε is a faster
                write.
              </p>
              <CommitWaitCard />
              <CodeBlock language="kotlin" caption="Commit wait over an interval clock (illustrative API)" code={COMMIT_WAIT_CODE} />
              <p>
                <strong>AWS</strong> offers the same idea outside Google. The Amazon Time Sync Service (169.254.169.123 from any EC2 instance)
                is backed by satellite-connected and atomic reference clocks, and on supported instance types it is exposed as a PTP hardware
                clock that AWS says keeps time within microseconds of UTC (announced November 2023). <strong>ClockBound</strong> (aws/clock-bound) is
                a daemon and client library that returns <code>earliest</code> and <code>latest</code> timestamps between which true time lies (the
                clock error bound) plus a status such as synchronized or free-running: the same shape as <code>TT.now()</code>.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="the-chain" title="The chain of successors at a glance" collapsible>
            <DataTable columns={["Approach", "What it does", "The limit that motivated the next"]} rows={SUCCESSOR_ROWS} />
          </Section>

          <Section id="leap-seconds" title="Leap seconds: step or smear" collapsible>
            <p>
              UTC follows the Earth’s rotation, which is irregular, so since 1972 the IERS has inserted 27 leap seconds, the last at the end of
              31 December 2016. An inserted second is written 23:59:60. POSIX time has no such second, so the kernel <strong>steps</strong>:
              it repeats a second, and for that second the wall clock goes backwards.
            </p>
            <p>
              That has broken things. After the leap second at the end of 30 June 2012, a Linux kernel bug left the high-resolution timer subsystem un-updated, so
              timers based on CLOCK_REALTIME expired a second early or late (fixed by John Stultz’s commit “timekeeping: Fix leapsecond
              triggered load spike issue”); Java and MySQL processes spun at full CPU, and Reddit, Mozilla and the Amadeus airline
              check-in system used by Qantas were among those reported hit. On 1 January 2017 part of Cloudflare’s DNS failed because a round-trip time computed
              from Go’s wall clock (time.Now was not monotonic then) went negative across the leap second and a random-number call panicked.
            </p>
            <p>
              The large clouds <strong>smear</strong> instead: they run their time servers slightly slow so the extra second is spread out and
              no clock ever jumps. Google smears linearly over 24 hours, from noon to noon UTC around the leap (about 11.6 ppm), on its public
              servers at time.google.com, and Google says Amazon uses the same smear. AWS’s NTP endpoints smear, but its PTP hardware clock
              does not: it inserts the leap second as UTC does. The catch is that a smeared clock disagrees with
              real UTC by up to half a second around the event.
            </p>
            <LeapSmearCard />
            <p>
              In November 2022 the General Conference on Weights and Measures (CGPM, Resolution 4) decided that the maximum allowed difference
              between UT1 and UTC would be increased in or before 2035. In October 2026 the next CGPM (Resolution 5) set the details:
              continuous UTC takes effect on 20 May 2027, with |UT1 − UTC| allowed to reach one hour, so no further leap seconds are
              planned. Smearing still matters for old timestamps and for software that must handle the 27 past leap seconds.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide what your system needs">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <p className="max-w-3xl">
            Most systems use two columns at once: NTP (or the cloud’s PTP-backed service) for every machine, plus logical clocks or fencing
            tokens wherever a decision must be correct even when a clock is wrong.
          </p>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
            <CodeBlock language="kotlin" caption="Durations need the monotonic clock" code={MONOTONIC_CODE} />
          </Section>

          <Section id="no-shared-now" title="The limit of physical time: no shared “now”">
            <p>
              However good the hardware, physical synchronization ends at an interval: NTP knows the offset to within ±δ/2, PTP to within
              its calibration, TrueTime to within ε. Two events closer together than that cannot be ordered by their timestamps, and an
              application that needs them ordered must either wait out the uncertainty (commit wait) or stop asking the clock.
            </p>
            <p>
              Stopping asking is what logical clocks do: Lamport clocks and vector clocks order events by the messages between them, not by
              time, and hybrid logical clocks keep a timestamp close to physical time while staying causal. That is the next page,{" "}
              <Link href="/concepts/gossip-heartbeats-clocks/#lamport" className={link}>
                gossip, heartbeats and logical clocks
              </Link>
              .
            </p>
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/gossip-heartbeats-clocks/" className={link}>
                    Gossip, heartbeats and logical clocks
                  </Link>
                  : ordering events without trusting wall clocks, and HLC.
                </>,
                <>
                  <Link href="/concepts/distributed-locks/#fencing" className={link}>
                    Distributed locks
                  </Link>
                  : why a TTL lease needs a fencing token when clocks drift and processes pause.
                </>,
                <>
                  <Link href="/concepts/consistency-and-quorums/" className={link}>
                    Consistency and quorums
                  </Link>
                  : where last-write-wins timestamps decide which replica’s value survives.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="sources" title="Sources" collapsible>
            <BulletList
              spacing="tight"
              items={[
                <a key="5905" href="https://www.rfc-editor.org/rfc/rfc5905" {...ext}>
                  RFC 5905, Network Time Protocol Version 4, June 2010
                </a>,
                <a key="8915" href="https://www.rfc-editor.org/rfc/rfc8915" {...ext}>
                  RFC 8915, Network Time Security for the Network Time Protocol, September 2020
                </a>,
                <span key="cristian">Cristian, “Probabilistic clock synchronization”, Distributed Computing 3(3), 1989</span>,
                <span key="tempo">
                  Gusella &amp; Zatti, “The accuracy of the clock synchronization achieved by TEMPO in Berkeley UNIX 4.3BSD”, IEEE TSE 15(7),
                  1989
                </span>,
                <span key="1588">IEEE 1588-2008 and 1588-2019, Precision Clock Synchronization Protocol</span>,
                <a key="spanner" href="https://research.google/pubs/spanner-googles-globally-distributed-database-2/" {...ext}>
                  Corbett et al., “Spanner: Google’s Globally-Distributed Database”, OSDI 2012
                </a>,
                <a key="smear" href="https://developers.google.com/time/smear" {...ext}>
                  Google Public NTP: leap smear
                </a>,
                <a key="aws" href="https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/set-time.html" {...ext}>
                  AWS: Amazon Time Sync Service
                </a>,
                <a key="clockbound" href="https://github.com/aws/clock-bound" {...ext}>
                  ClockBound on GitHub
                </a>,
                <a key="chrony" href="https://chrony-project.org/doc/4.6/chrony.conf.html" {...ext}>
                  chrony.conf documentation (makestep, maxslewrate)
                </a>,
                <a key="clock_gettime" href="https://man7.org/linux/man-pages/man2/clock_gettime.2.html" {...ext}>
                  Linux clock_gettime(2) man page
                </a>,
                <a key="cgpm" href="https://www.bipm.org/en/cgpm-2022/resolution-4" {...ext}>
                  CGPM 2022, Resolution 4: on the use and future development of UTC
                </a>,
                <a key="cgpm26" href="https://www.bipm.org/en/cgpm-2026/resolution-5" {...ext}>
                  CGPM 2026, Resolution 5: on the technical actions needed to ensure the continuity of UTC
                </a>,
                <a key="ntpd" href="https://www.ntp.org/documentation/4.2.8-series/clock/" {...ext}>
                  ntpd 4.2.8 documentation: clock state machine (step threshold, stepout)
                </a>,
                <a key="cf" href="https://blog.cloudflare.com/how-and-why-the-leap-second-affected-cloudflare-dns/" {...ext}>
                  Cloudflare, “How and why the leap second affected Cloudflare DNS”, 2017
                </a>,
              ]}
            />
          </Section>
        </div>
      </ClockSyncProvider>
    </ConceptPage>
  );
}
