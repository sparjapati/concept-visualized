import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { DiscoveryProvider, DiscoverySim, ShowDiscovery } from "@/components/sims/discovery/discovery-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { initial } from "@/lib/sim/discovery";
import { conceptMetadata } from "@/lib/metadata";
import { OPTIONS, DECISIONS, PITFALLS, TAKEAWAYS } from "./content";

const slug = "service-discovery";
export const metadata = conceptMetadata(slug);

export default function DiscoveryPage() {
  return (
    <ConceptPage slug={slug}>
      <DiscoveryProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><DiscoverySim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="Who serves inventory right now?">
              <p>Checkout calls inventory by name. Yesterday that meant servers A and B. Today B crashes and the platform starts C at a different address. Hard-coded IPs send traffic to B until someone edits configuration and rolls it out.</p>
              <p>A registry maintains a mapping from a logical service name to endpoints such as IP and port pairs. Instances or an orchestrator publish changes. A caller or router reads that list and chooses a destination. Discovery supplies candidates. The load balancer chooses among them.</p>
              <ShowDiscovery action={{ ...initial }}>Inspect the stale client cache</ShowDiscovery>
            </Section>
            <Section id="lease" title="Why a crashed instance stays listed">
              <p>A graceful shutdown can mark an instance unready, stop new traffic, drain existing requests and unregister. A crash skips those steps. In this lab B last renewed its lease at 0 seconds and dies at 1 second. Its entry expires at 6 seconds. C becomes ready and registers at 4 seconds.</p>
              <p>The default client refreshes at 0, 10 and 20 seconds. Even after the registry removes B, this client waits until second 10 to learn about C. Nine seconds of sending six calls per second to B produces 54 failures. Shorten the poll interval to two seconds and watch C take a share before B disappears.</p>
              <ShowDiscovery action={{ ...initial, strategy: "watch" }}>Watch updates at the proxy</ShowDiscovery>
            </Section>
            <Section id="routing" title="Client-side and server-side discovery">
              <p>A client-side library keeps endpoints locally and calls one directly. A server-side proxy offers a stable address and forwards requests to discovered endpoints. A proxy adds a forwarding hop and needs its own redundancy. A library distributes configuration, resource costs and rollout responsibility across callers.</p>
              <p>The example proxy watches for changes. At seconds 1–3, six calls per second fail. At seconds 4–5, C joins and four calls per second fail. The total falls to 26. Either a client or a proxy can use polling or watches. Update timing explains the difference in this experiment.</p>
              <ShowDiscovery action={{ ...initial, strategy: "watch", outage: true, second: 12 }}>Disconnect the update stream</ShowDiscovery>
            </Section>
            <Section id="outage" title="When the registry cannot be reached">
              <p>Block the route updates while keeping data traffic connected. The registry still knows C is healthy. The proxy keeps A and B until its watch reconnects at second 16. Replaying the same outage with ten-second polling leaves B in the cache until second 20.</p>
              <p>A last-known list helps when surviving endpoints still work. A new process with an empty cache has no such fallback. Bound how long snapshots can be used, refresh after reconnecting and consider local ejection of repeatedly failing endpoints. Stagger refreshes so reconnecting clients do not all hit the registry together.</p>
            </Section>
          </div>
        </div>
      </DiscoveryProvider>
      <div className="max-w-3xl">
        <Section id="practice" title="Eureka and Consul in practice">
              <p>Netflix Eureka clients register, send heartbeats and cache registry information. A heartbeat says the instance can renew its registration. An overloaded instance can still renew while failing real work. Eureka’s self-preservation behavior can also delay eviction during widespread renewal loss.</p>
              <p>Consul tracks services and associated health checks. Clients can use DNS or its HTTP API to discover instances. A passing-only health query can exclude unhealthy instances without deleting their registrations. Check readiness for the actual operation and account for DNS caching. The timings in the lab are illustrative.</p>
          <p>Further reading on <a className="underline underline-offset-4 hover:text-flow-primary" href="https://github.com/Netflix/eureka/wiki/Eureka-at-a-glance">Netflix Eureka</a> and <a className="underline underline-offset-4 hover:text-flow-primary" href="https://developer.hashicorp.com/consul/docs/discover">Consul service discovery</a>.</p>
        </Section>
      </div>
      <Section id="how-to-decide" title="Where should discovery happen?">
        <DecisionTable options={OPTIONS} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
