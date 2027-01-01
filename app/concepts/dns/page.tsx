import { Analogy } from "@/components/concept/analogy";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { DnsProvider, DnsSim, FailoverSim, ShowDns } from "@/components/sims/dns/dns-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { DECISIONS, PITFALLS, RECORDS, TAKEAWAYS } from "./content";

export const metadata = conceptMetadata("dns");
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function DnsPage() {
  return (
    <ConceptPage slug="dns">
      <DnsProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><DnsSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="lookup" title="Who knows the address of api.example.com?">
              <p>
                Your API moves to a new server. Hard-coded IP addresses would force every client to update.
                DNS lets clients keep using the same name while you change the address behind it.
                There’s a catch. Two clients can ask for that name at the same time and get different answers.
              </p>
              <p>
                Suppose a browser needs a new connection and has no cached address. Its DNS client asks a
                <strong> recursive resolver</strong> for an IPv4 address, the A record. The resolver does the
                work of following referrals. On a cold lookup it starts with known root server addresses.
              </p>
              <ol className="list-decimal space-y-3 pl-5">
                <li>The <strong>root</strong> points the resolver to servers for the top-level domain <code>.com</code>.</li>
                <li>A <strong>.com server</strong> points it to the name servers responsible for <code>example.com</code>.</li>
                <li>An <strong>authoritative server</strong> for that zone returns the address of <code>api.example.com</code>. The resolver sends the result back to the client.</li>
              </ol>
              <ShowDns action={{ type: "preset", name: "cold" }}>Show me a cold lookup</ShowDns>
              <p>
                The client asks for a complete result (recursion). The resolver asks successive servers for their best answer (iteration).
                Each referral delegates responsibility for a part of the naming tree. The simulation assumes the resolver already has
                usable addresses for the referred servers. In practice, a parent can include address records called <strong>glue</strong>,
                especially when finding a child’s name server would otherwise require asking that very server.
              </p>
              <Analogy items={[
                { analogy: "You ask a librarian to find a book for you", stands_for: "recursive lookup" },
                { analogy: "A central directory tells the librarian which branch to contact", stands_for: "referral" },
                { analogy: "The branch maintains the book’s shelf location", stands_for: "authoritative record" },
                { analogy: "The librarian keeps the answer on a dated slip", stands_for: "cached answer with a TTL" },
              ]} />
            </Section>

            <Section id="ttl" title="Why the next lookup takes a shortcut">
              <p>
                A time to live (TTL) tells a cache how many seconds it may normally reuse a record.
                At t = 0 the resolver gets a 60-second answer. At t = 10 it can answer immediately with 50 seconds left.
                Reading the entry doesn’t restart its timer.
              </p>
              <ShowDns action={{ type: "preset", name: "warm" }}>Show me a cache hit at 10s</ShowDns>
              <p>
                Choose <strong>Skip to expiry</strong>. The resolver still knows the zone’s servers, so it asks
                only the authority. Change the TTL to 10 seconds and skip again. The new TTL applies when the
                resolver fetches the next answer. An idle cache can expire without anyone making a query.
              </p>
              <p>
                The model isolates two recursive caches. Browsers and operating systems can also cache answers,
                and a resolver may evict records early or refresh them in advance.
              </p>
            </Section>

            <Section id="geodns" title="GeoDNS and the view from each region">
              <p>
                Switch from US to EU. The example authority chooses a healthy endpoint in the resolver’s region.
                Switching back reveals the first resolver’s separate cache. A <ConceptLink slug="cdn" className={link}>CDN</ConceptLink> can
                use a similar policy to direct clients to an edge location.
              </p>
              <p>
                The authority usually sees the resolver’s source address. A traveller using a distant corporate resolver may
                therefore get a distant server. <a className={link} href="https://www.rfc-editor.org/rfc/rfc7871.html">EDNS Client Subnet</a> can
                provide a client network prefix, at a cost in privacy and cache sharing.
              </p>
            </Section>

            <Section id="failover" title="DNS succeeds, but the connection fails">
              <p>
                At t = 10 the US endpoint fails. The authority immediately starts giving out the EU address.
                The US resolver still has 50 seconds on its original answer. DNS returns an address successfully,
                then the client tries to connect to a dead server.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowDns action={{ type: "preset", name: "outage" }}>Show me the failed connection</ShowDns>
                <ShowDns action={{ type: "preset", name: "recovered" }}>Retry at expiry</ShowDns>
              </div>
              <p>
                Restore the US endpoint after the refresh. Traffic stays in Europe until the EU answer expires.
                DNS changes affect future lookups. Existing connections need their own timeout, retry or drain policy.
              </p>
            </Section>
          </div>
        </div>
      </DnsProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="traffic" title="How long until traffic moves?">
          <p>
            Real health checks take time. A resolver that refreshes just before detection can cache the failed endpoint
            for nearly another full TTL. Move the slider to 40 seconds with a 10-second detection delay.
            The 30-second group has switched completely, while half the 60-second group still uses the failed address.
          </p>
          <FailoverSim />
          <p>
            This estimates new connection attempts under the stated assumptions. A shared resolver serving a large
            office can move many users at once. For faster recovery, keep a stable address in front of a
            <ConceptLink slug="load-balancing" className={link}> load balancer</ConceptLink> that can remove unhealthy backends.
          </p>
        </Section>
        <Section id="records" title="What else can a name tell you?">
          <DataTable columns={["Type", "Question", "Example"]} rows={RECORDS} />
          <p>
            A CNAME introduces another lookup if the target address is missing from the cache.
            Both the alias and the target have their own TTLs. A name can also have several addresses of the same type.
          </p>
        </Section>
        <Section id="debug" title="Inspect a real lookup" collapsible>
          <CodeBlock language="shell" caption="Run with dig installed" code={`dig example.com A +noall +answer
dig example.com NS +short
dig +trace example.com A`} />
          <p>
            The first command asks your configured resolver. Read the answer from left to right as name, remaining TTL in seconds,
            class, type and address. The second lists authoritative servers. The trace follows referrals itself, so its path may
            differ from a cached lookup. It needs direct DNS access to external servers.
          </p>
          <p>
            <strong>NXDOMAIN</strong> means the name doesn’t exist. <strong>NODATA</strong> means the name exists but has
            no record of the requested type. Both can be cached. For a negative answer with an SOA, the smaller of its TTL
            and SOA MINIMUM sets the negative lifetime. <strong>SERVFAIL</strong> means resolution failed. Investigate
            the servers and DNSSEC validation before assuming a record is missing.
          </p>
          <p className="text-sm text-muted-foreground">
            Further reading on <a className={link} href="https://www.rfc-editor.org/rfc/rfc1034.html">resolution and delegation</a>,{" "}
            <a className={link} href="https://www.rfc-editor.org/rfc/rfc2308.html">negative caching</a> and{" "}
            <a className={link} href="https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-simple-configs.html">Route 53 health checks</a>.
          </p>
        </Section>
      </div>
      <Section id="how-to-decide" title="How to decide on a TTL">
        <DecisionTable options={["Short", "Long"]} rows={DECISIONS} />
        <p className="max-w-3xl">Shorter TTLs increase authoritative query traffic. For a planned migration, lower the TTL ahead of time, verify the new endpoint, switch the record and monitor both destinations before retiring the old one.</p>
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
