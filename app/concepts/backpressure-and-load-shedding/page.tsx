import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { PressureProvider, PressureSim, ShowPressure } from "@/components/sims/backpressure/pressure-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { initial } from "@/lib/sim/backpressure";
import { conceptMetadata } from "@/lib/metadata";
import { OPTIONS, DECISIONS, PITFALLS, TAKEAWAYS } from "./content";

const slug = "backpressure-and-load-shedding";
export const metadata = conceptMetadata(slug);

export default function PressurePage() {
  return (
    <ConceptPage slug={slug}>
      <PressureProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><PressureSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="What happens when 80 jobs arrive and only 20 finish?">
              <p>An image service normally receives ten uploads a second. Its workers can resize twenty. At second five a campaign sends eighty uploads per second for five seconds. Scaling takes time. Every second of the burst leaves sixty jobs that must wait somewhere or be refused.</p>
              <p>Start with forty waiting slots. During the first burst second, twenty jobs finish, forty wait and twenty are rejected. A full queue still admits replacement work as the consumer makes progress.</p>
              <ShowPressure action={{ ...initial }}>Inspect the first burst second</ShowPressure>
            </Section>
            <Section id="buffer" title="A larger queue buys time">
              <p>Choose Queue all and inspect second nine. The backlog reaches 300 jobs. At twenty jobs per second it takes fifteen seconds to drain those jobs if new arrivals stop. With ten new jobs arriving every second, only ten spare slots remain per second. Clearing the backlog takes thirty seconds.</p>
              <p>A buffer absorbs bursts when the long-run processing rate exceeds demand. Sustained overload keeps consuming memory or disk. A response deadline can expire long before the buffer fills.</p>
              <ShowPressure action={{ ...initial, policy: "pause", second: 9 }}>Pause the producer during the burst</ShowPressure>
            </Section>
            <Section id="pressure" title="Backpressure moves waiting upstream">
              <p>The consumer advertises how much work it can accept. A cooperative producer only sends that much. At the end of second nine the queue holds forty jobs and 260 still wait upstream. No jobs were discarded. Their total waiting work is unchanged.</p>
              <p>A file reader can stop reading. A stream subscriber can request another batch when it has capacity. An independent visitor arriving at checkout cannot be paused indefinitely. The upstream system needs its own storage limit, deadline or rejection policy.</p>
              <ShowPressure action={{ ...initial, slow: true, second: 9 }}>Slow the consumer and reject excess work</ShowPressure>
            </Section>
            <Section id="shedding" title="When to shed load">
              <p>With a slower consumer the service finishes ten jobs each second during the burst. Keeping forty slots lets it retain forty jobs and reject 310 over five seconds. Once arrivals return to ten per second, the queue stays full until the consumer recovers.</p>
              <p>Reject work before expensive processing. For an HTTP service, 429 can signal a caller-specific limit and 503 can signal temporary service overload. When retrying is appropriate, use a bounded retry budget and jitter. Otherwise the rejected work can return all at once.</p>
            </Section>
          </div>
        </div>
      </PressureProvider>
      <div className="max-w-3xl">
        <Section id="practice" title="Size the queue from the time budget">
              <p>Suppose callers allow two seconds of queueing. At a steady twenty completions per second, forty waiting jobs already consume that allowance for a new arrival. Reserve time for processing and network delays when starting from an end-to-end deadline.</p>
              <p>Treat this as a first estimate. Job sizes vary and throughput can fall under pressure. Track queue age, rejection rate, successful throughput and tail latency together. Reserve capacity for critical requests so expensive background jobs cannot monopolize every worker.</p>
          <p>Further reading on <a className="underline underline-offset-4 hover:text-flow-primary" href="https://www.reactive-streams.org/">Reactive Streams</a> and <a className="underline underline-offset-4 hover:text-flow-primary" href="https://sre.google/sre-book/handling-overload/">Google SRE on overload</a>.</p>
        </Section>
      </div>
      <Section id="how-to-decide" title="When should a producer pause or a service reject work?">
        <DecisionTable options={OPTIONS} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
