import { ConceptPage } from "@/components/concept/concept-page";
import { ConceptLink } from "@/components/concept/concept-link";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { conceptMetadata } from "@/lib/metadata";
import { QueueSim } from "./queue-sim";

const slug = "autoscaling";
export const metadata = conceptMetadata(slug);

export default function AutoscalingPage() {
  return (
    <ConceptPage slug={slug}>
      <Section id="burst" title="Why is the queue still growing?">
        <p>Autoscaling adjusts capacity as demand changes. Imagine a photo app that queues each upload for resizing. Two workers each finish 10 images per minute, just enough for the usual 20 uploads. During minutes 3 through 6, uploads jump to 80 per minute.</p>
        <p>At minute 3 the controller asks for eight workers. Six are still starting, so 60 images carry over. At the end of minute 4, 120 are waiting. Try setting startup to zero and compare the peak.</p>
      </Section>
      <QueueSim />
      <Section id="controller" title="How many workers should we request?">
        <p>Every minute, estimate the processing rate needed to accept new work and clear a share of the backlog. Divide by one worker’s throughput and round up.</p>
        <p className="rounded-lg bg-muted p-4 font-mono text-sm">Workers needed = ceil((jobs per minute + queued jobs ÷ drain minutes) ÷ jobs per worker per minute)</p>
        <p>At the start of minute 4 we have 60 waiting and 80 arriving. To clear the backlog in two minutes, budget 30 extra jobs per minute. That takes 11 workers. The default limit allows 10, and only two are ready.</p>
        <p>The drain target guides each decision. Recalculating it every minute spreads out the remaining work, so it cannot guarantee a deadline. For a deadline, track the oldest job’s age and the time remaining.</p>
      </Section>
      <Section id="signals" title="Which signal should drive autoscaling?">
        <p><strong>For queued work,</strong> start with arrival rate, queue depth and measured throughput. Alert on the age of the oldest job. A worker waiting for storage can have low CPU while uploads pile up.</p>
        <p><strong>For synchronous requests,</strong> try concurrent requests per healthy instance. Check tail latency and downstream capacity before adding replicas. Compare the <ConceptLink slug="horizontal-vertical-auto-scaling" className="underline">scaling strategies for a ticket sale</ConceptLink>.</p>
      </Section>
      <Section id="limits" title="When should we stop scaling?">
        <p>Set the limit to two. Once traffic settles, all capacity goes to new uploads and the backlog stays flat. Increase the limit to four and inspect minute 16. How much work is left?</p>
        <p>In production, cap the pool at a level the database can sustain. If the queue still grows, apply <ConceptLink slug="backpressure-and-load-shedding" className="underline">backpressure</ConceptLink>. When shrinking the pool, wait for sustained low demand and let active workers finish their jobs.</p>
      </Section>
      <Section id="assumptions" title="How the simulator schedules workers" collapsible>
        <p>The model knows the current minute’s arrivals, assumes identical jobs and counts work in whole minutes. Each new worker keeps its original ready time across decisions. Scale-in removes the newest requests first between batches. There are no failed jobs, retries or shutdown delays.</p>
      </Section>
      <Section id="key-takeaways" title="Key takeaways">
        <Takeaways items={[
          "Matching arrivals keeps the backlog steady. Clearing it needs spare capacity.",
          "Count only ready workers when estimating how much work can finish now.",
          "Use job age to check the user experience and protect downstream services with a capacity limit.",
        ]} />
      </Section>
    </ConceptPage>
  );
}
