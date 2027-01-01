import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { DispatchSim, RideHailingProvider, ShowRide } from "@/components/sims/ride-hailing/dispatch-sim";
import { LocationLoadPanel } from "@/components/sims/ride-hailing/location-load-panel";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY, BOTTLENECKS, CLAIM, DECIDE_OPTIONS, DECISIONS, ESTIMATES, FRAMES, FUNCTIONAL, KOTLIN_RING, NON_FUNCTIONAL,
  PITFALLS, STALE_4S, TABLES, TAKEAWAYS,
} from "./content";

const slug = "design-ride-hailing";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

const H3_BLOG = "https://www.uber.com/en-US/blog/h3/";
const H3_DOCS = "https://h3geo.org/docs/highlights/aggregation/";
const RANNEY_TALK = "https://www.infoq.com/presentations/uber-market-platform";
const RANNEY_SUMMARY = "https://highscalability.com/how-uber-scales-their-real-time-market-platform/";
const RINGPOP = "https://www.uber.com/en-US/blog/ringpop-open-source-nodejs-library/";
const SCHEMALESS = "https://www.uber.com/en-US/blog/schemaless-part-one-mysql-datastore/";
const REDIS_SET = "https://redis.io/docs/latest/commands/set/";
const REDIS_GEOSEARCH = "https://redis.io/docs/latest/commands/geosearch/";

export default function RideHailingPage() {
  return (
    <ConceptPage slug={slug}>
      <RideHailingProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><DispatchSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="requirements" title="Requirements">
              <p>
                “Design Uber” is three problems stacked together: know where every free driver is right now, find the
                best one for a rider in a few seconds without giving that driver to anyone else, and then run the trip as
                a reliable record from request to payment. Pin the scope down first.
              </p>
              <SubHeading>Functional</SubHeading>
              <BulletList items={FUNCTIONAL} />
              <SubHeading>Non-functional</SubHeading>
              <BulletList items={NON_FUNCTIONAL} />
              <p>
                Out of scope unless asked: payments and payouts, ratings, scheduled rides, food delivery. Name surge pricing
                and pooling as follow-ups; they reuse the same index.
              </p>
            </Section>

            <Section id="estimates" title="Back-of-the-envelope estimates">
              <p>
                Illustrative inputs: 1 million drivers online at the peak, each sending its location every 4 seconds, 2 million
                riders with the app open, 20 million rides a day and a peak three times the average. The method is on the{" "}
                <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-the-envelope estimation</ConceptLink> page.
              </p>
              <DataTable columns={["Quantity", "How", "Result"]} rows={ESTIMATES} />
              <p>
                Three things fall out. Location updates are by far the biggest write load, hundreds of times the ride
                requests. The live index is tiny (tens of MB), so it is sharded for write throughput and locality, not
                size. And millions of open sockets make connection holding its own tier. For scale, Uber’s 2015 talk on its
                dispatch rewrite gave the geospatial index a design goal of a million writes per second, derived from
                drivers sending an update every 4 seconds (<a className={link} href={RANNEY_TALK}>Matt Ranney, QCon London 2015</a>,{" "}
                <a className={link} href={RANNEY_SUMMARY}>summary</a>).
              </p>
            </Section>

            <Section id="api" title="API: a socket for the live stream, HTTP for the rest">
              <p>
                Drivers and riders with an active trip keep a persistent connection, usually a{" "}
                <ConceptLink slug="websockets" className={link}>WebSocket</ConceptLink> or a long-lived mobile socket, because
                the server must push offers and positions without being asked (polling every second from millions of phones
                is wasteful; the trade-offs are on <ConceptLink slug="real-time-updates" className={link}>real-time updates</ConceptLink>).
                Frames are illustrative JSON; production apps use a compact binary encoding.
              </p>
              <CodeBlock language="json" caption="Driver → location service, every few seconds while online" code={FRAMES.location} />
              <CodeBlock language="http" caption="Rider requests a ride; the key makes a retried request return the same ride" code={FRAMES.request} />
              <p>
                The <code>Idempotency-Key</code> matters on mobile networks: the request may reach the server and the
                response get lost, and the app retries. The server stores the key with the ride it created and returns
                that ride again (see <ConceptLink slug="idempotency" className={link}>idempotency</ConceptLink>).
              </p>
              <CodeBlock language="json" caption="Dispatch → one driver: an offer with an expiry" code={FRAMES.offer} />
              <CodeBlock language="json" caption="Driver → dispatch: the reply (no reply before expiresAt counts as a decline)" code={FRAMES.reply} />
              <CodeBlock language="json" caption="Server → rider, every update while the driver approaches" code={FRAMES.trip} />
            </Section>

            <Section id="data-model" title="Data model">
              <DataTable columns={["Store", "Shape", "Why", "Partitioning"]} rows={TABLES} />
              <p>
                The split is by how long data matters. A position is worthless after a few seconds, so the live index is
                memory only and is rebuilt from the stream if a node dies. A trip involves money and disputes, so it goes to
                a durable, replicated store. Uber built Schemaless, an append-only sharded datastore on MySQL, when trip data
                outgrew a single Postgres (<a className={link} href={SCHEMALESS}>Uber Engineering, 2016</a>); any
                partitioned store works in an interview (see <ConceptLink slug="database-scaling" className={link}>database scaling</ConceptLink>).
              </p>
            </Section>

            <Section id="high-level" title="High-level design">
              <FlowChain label="Path of a location update" steps={[
                { label: "Driver app", detail: "GPS fix every few s" },
                { label: "Connection gateway", detail: "holds the socket", tone: "primary" },
                { label: "Location service", detail: "lat/lng → cell", tone: "primary" },
                { label: "Spatial index", detail: "in memory, sharded by city/cell", tone: "success" },
                { label: "Location log", detail: "→ cold storage", tone: "side" },
              ]} />
              <FlowChain label="Path of a ride request" className="mt-3" steps={[
                { label: "Rider app", detail: "POST /rides" },
                { label: "Trip service", detail: "create ride: requested", tone: "primary" },
                { label: "Dispatch", detail: "ring search, rank by ETA", tone: "primary" },
                { label: "Claim + offer", detail: "one driver at a time", tone: "side" },
                { label: "Driver accepts", detail: "trip: accepted", tone: "success" },
                { label: "Notifications", detail: "push to both apps" },
              ]} />
              <p>
                <strong>Gateways</strong> hold sockets and forward frames. The <strong>location service</strong> maps each
                update to a cell and moves the driver between cell sets in the <strong>spatial index</strong>, and appends the
                raw update to a log that a consumer batches into cold storage. The <strong>trip service</strong> owns the
                ride record and its state machine. <strong>Dispatch</strong> reads the index, ranks candidates and runs offers.
                State changes are published as events, so notifications, pricing and analytics subscribe instead of being
                called (see <ConceptLink slug="message-queue-vs-pubsub" className={link}>message queue vs pub/sub</ConceptLink>).
              </p>
              <p>
                Uber described the same split in 2015: a supply service for drivers, a demand service for riders, and DISCO
                (dispatch optimisation) matching them, with a geospatial index that first filters nearby candidates and then
                asks a routing service for ETAs (<a className={link} href={RANNEY_SUMMARY}>talk summary</a>).
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="nearby" title="Deep dive: finding nearby drivers">
              <p>
                Press Request. Dispatch looks up the rider’s cell (dark), then ring 1 (the 8 cells around it), ring 2,
                and so on. It stops when it has three candidates <em>and</em> the third is no farther than the nearest edge of the
                block it has scanned: until then, an unscanned cell could still hold someone closer. Stopping at the first ring
                with enough drivers is the classic bug.
              </p>
              <ShowRide action={{ type: "preset", name: "basic" }}>Request a ride downtown</ShowRide>
              <p>
                Cell size is the knob. In a sparse suburb, 250 m cells mean many empty cells scanned before anyone turns up; 1
                km cells find them in a couple of rings but check every driver in a big area. Compare “cells” and “checked”.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowRide action={{ type: "preset", name: "smallCells" }}>Suburb, 250 m cells</ShowRide>
                <ShowRide action={{ type: "preset", name: "bigCells" }}>Suburb, 1 km cells</ShowRide>
              </div>
              <p>
                The sim uses squares on a flat map. Real systems use cells on the sphere: geohash strings, Google’s S2 cells,
                or Uber’s H3 hexagons. Uber’s 2015 talk describes S2 level-12 cells (3.31 to 6.38 km²) as the shard key of
                its supply index (<a className={link} href={RANNEY_SUMMARY}>summary</a>). In 2018 it published H3, a
                hexagonal grid with sixteen resolutions, chosen because a hexagon has one distance to all six neighbours
                (squares have two) and because hexagons reduce the quantisation error as people move through a city
                (<a className={link} href={H3_BLOG}>H3 announcement</a>, <a className={link} href={H3_DOCS}>H3 docs</a>).
                Geohash precision, quadtrees and the S2/H3 comparison are covered in depth on{" "}
                <ConceptLink slug="proximity-search" className={link}>proximity search</ConceptLink>.
              </p>
              <Callout>
                Straight-line ETA is a stand-in. The index gives a coarse shortlist; the real ranking asks a routing engine
                for the driving time over the road graph (one-way streets, rivers, traffic), and may weigh acceptance
                likelihood and where the driver is heading.
              </Callout>
            </Section>

            <Section id="freshness" title="Deep dive: location updates and staleness">
              <p>
                The index only knows where each driver <em>was</em> at its last report. The hollow rings on the map are those
                reported positions, and the index files each driver under the cell of its ring; the dots are where the cars
                really are. Switch the sim to 10-second
                reports and watch the gap grow.
              </p>
              <ShowRide action={{ type: "preset", name: "stale" }}>Report every 10 s</ShowRide>
              <p>
                It is a straight trade. Writes per second are drivers ÷ interval; drift is speed × time since the report, up to
                one interval. At 30 km/h and 4 s that is up to {Math.round(STALE_4S.maxM)} m, {Math.round(STALE_4S.avgM)} m on
                average: less than a block, and well inside the error of a phone’s GPS in a city canyon (see{" "}
                <ConceptLink slug="how-gps-works" className={link}>how GPS works</ConceptLink>).
              </p>
              <LocationLoadPanel />
              <p>
                Apps adapt the interval: often while a driver is approaching a pickup, rarely while parked, never while
                offline. The server can also extrapolate from heading and speed instead of asking for more updates.
              </p>
            </Section>

            <Section id="offers" title="Deep dive: offers, declines and timeouts">
              <p>
                Dispatch offers the ride to one driver at a time and waits for a reply up to a deadline. A decline or a
                silent timeout moves the offer to the next candidate; when the list runs out, it searches again without the
                drivers who already said no. Every miss adds directly to the rider’s wait, so watch the “matched” time.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowRide action={{ type: "preset", name: "decline" }}>First driver declines</ShowRide>
                <ShowRide action={{ type: "preset", name: "timeout" }}>First driver ignores it</ShowRide>
              </div>
              <p>
                That is why the acceptance window is short and why ranking goes beyond ETA. Offering to several drivers
                at once (first to accept wins) cuts the wait but annoys the drivers who lose the race; some systems do it only
                after a decline. Uber’s talk also describes planning ahead, for example matching a driver who is about to
                finish a nearby trip (<a className={link} href={RANNEY_SUMMARY}>summary</a>).
              </p>
            </Section>

            <Section id="claim" title="Deep dive: one driver, one rider">
              <p>
                Two riders a block apart request at the same moment. Two dispatchers read the same index and both pick the
                same nearest driver. With an <strong>atomic claim</strong>, the first compare-and-set (driver: available →
                offered to ride A) wins and the second fails, so ride B goes straight to its next candidate.
              </p>
              <ShowRide action={{ type: "preset", name: "rival" }}>Two riders, atomic claim</ShowRide>
              <p>
                Without the claim, both rides offer the same driver. The driver accepts the first; ride B’s accept bounces
                four seconds later and B starts over, having lost a whole offer round, while the driver saw two offers at once.
              </p>
              <ShowRide action={{ type: "preset", name: "noClaim" }}>Two riders, no claim</ShowRide>
              <p>
                The claim is a short lease: <code>SET … NX PX</code> in Redis, or a conditional write in the store that owns the
                driver, with a TTL equal to the offer window so a crashed dispatcher cannot strand a driver
                (<a className={link} href={REDIS_SET}>Redis SET</a>). Keep it on the same shard as the driver’s index entry so
                the check is local. Locks, leases and fencing tokens are on{" "}
                <ConceptLink slug="distributed-locks" className={link}>distributed locks</ConceptLink>.
              </p>
              <CodeBlock language="text" caption="Claiming a driver for an offer, then confirming on accept" code={CLAIM} />
            </Section>

            <Section id="trip-state" title="Deep dive: the trip state machine">
              <p>
                The chips under the map are the trip’s life: requested → offered → accepted → arriving → on trip → completed,
                with cancelled reachable from any state before the trip starts. Every transition is a conditional update
                (only “offered” may become “accepted”) appended to the trip’s history, so a duplicated or late message cannot
                move a trip backwards, and the history explains every fare and dispute.
              </p>
              <ShowRide action={{ type: "preset", name: "basic" }}>Run one trip to completion</ShowRide>
              <p>
                The rider and driver apps render the state from server pushes and resync on reconnect by fetching the trip.
                Each transition is also published as an event: notifications, the fare calculator and the payments system
                (via a queue, with retries) react without dispatch calling them.
              </p>
            </Section>

            <Section id="sharding" title="Deep dive: sharding the index">
              <p>
                Searches are local, so shard by geography: by city first, then by cell inside a big city. A search then
                touches one shard and, near a border, its neighbours, queried in parallel. Sharding by driver id would make
                every search ask every shard.
              </p>
              <p>
                Uber built Ringpop for this: a library that puts service instances on a{" "}
                <ConceptLink slug="consistent-hashing" className={link}>consistent hash ring</ConceptLink>, keeps membership with a
                SWIM-style gossip protocol, and forwards each request to the instance that owns its key; its original user
                was the geospatial service that tracks driver locations (<a className={link} href={RINGPOP}>Uber Engineering, 2016</a>).
                Hot cells are the catch: a stadium emptying puts thousands of riders and drivers in a few cells, so dense areas
                need finer cells or more shards, the same hot-key problem as in a{" "}
                <ConceptLink slug="design-distributed-cache" className={link}>distributed cache</ConceptLink>.
              </p>
            </Section>
          </div>
        </div>
      </RideHailingProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="bottlenecks" title="Bottlenecks and trade-offs">
          <DataTable columns={["Where", "Why it hurts", "Mitigation"]} rows={BOTTLENECKS} />
          <p>
            Two trade-offs to say out loud. <strong>Freshness vs write load</strong>: halving the report interval doubles
            index writes to halve drift. <strong>Match speed vs match quality</strong>: offering the nearest driver
            immediately is fast; waiting a moment to match several riders and drivers together (batch matching) gives
            better pairs overall at the cost of a little delay.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: square cells, hexagons or a quadtree">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECISIONS} />
        <p className="max-w-3xl">
          Square cells are also what Redis GEO gives you: positions are stored in a sorted set with a geohash-derived score,
          and <code>GEOSEARCH … BYRADIUS</code> returns members within a radius (<a className={link} href={REDIS_GEOSEARCH}>Redis GEOSEARCH</a>).
          For a city-sized fleet that is often all the index you need.
        </p>
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="follow-ups" title="Follow-up questions interviewers ask">
          <SubHeading>How do you compute a real ETA?</SubHeading>
          <p>
            Model the roads as a weighted graph (intersections and road segments, weights from live and historical speeds)
            and run a shortest-path search; plain Dijkstra is too slow at city scale, so routing engines precompute shortcuts
            (contraction hierarchies or similar) and add a learned correction for traffic. Dispatch asks for ETAs for the
            shortlist only.
          </p>
          <SubHeading>How does surge pricing work?</SubHeading>
          <p>
            Count open requests (demand) and available drivers (supply) per cell over a short window and raise the price
            multiplier where demand outstrips supply, smoothing over neighbouring cells so prices do not jump block to block.
            Uber says it calculates surge by measuring supply and demand in hexagons in each city
            (<a className={link} href={H3_BLOG}>H3 announcement</a>). The quote shown to the rider is stored and referenced by
            the request (<code>fareQuoteId</code>), so the price cannot change between quote and request.
          </p>
          <SubHeading>How would you add pooling?</SubHeading>
          <p>
            Candidates become drivers already on a trip whose route can absorb another pickup and drop-off within a detour
            limit for everyone on board. It is a route-insertion problem, solved on the road graph, and the trip record grows
            several riders and stops.
          </p>
          <SubHeading>Where do payments fit?</SubHeading>
          <p>
            Outside the hot path. Completing a trip publishes an event; a payments service authorises an amount when the ride
            is requested and captures the final fare afterwards, with idempotency keys on every call to the processor so a
            retry never charges twice.
          </p>
          <SubHeading>How does it work across regions?</SubHeading>
          <p>
            Cities are natural units: home each city in one region, so its index, dispatch and trips are local, and fail a
            city over to another region on disaster. Trip records replicate across regions for durability; the live index
            does not need to (it rebuilds from the next few seconds of updates). See{" "}
            <ConceptLink slug="multi-region-architecture" className={link}>multi-region architecture</ConceptLink>.
          </p>
          <SubHeading>What about fraud?</SubHeading>
          <p>
            GPS spoofing (fake positions to win offers or inflate fares) is caught by checking physically impossible jumps
            between updates, comparing with network location, and matching trips to the road graph. Collusion between
            accounts and promo abuse are found offline from the location history and trip events.
          </p>
          <SubHeading>Push locations to the server, or have the server pull?</SubHeading>
          <p>
            Push. The phone knows when it has a new fix and when it is moving; a server polling a million phones would need
            a connection to each anyway and would ask parked cars as often as moving ones. Pull fits the rider’s map of
            nearby cars, which can be fetched (or pushed) every few seconds from the index.
          </p>
        </Section>

        <Section id="in-code" title="What it looks like in code" collapsible>
          <p>The ring search over a grid index, with the stop rule that keeps it correct at cell borders.</p>
          <CodeBlock language="kotlin" caption="GridIndex.nearest (imports from kotlin.math omitted)" code={KOTLIN_RING} />
          <p>
            Updating a driver is two set operations: remove the id from its old cell, add it to the new one, and
            overwrite its position. Remove it from the index when it is claimed and put it back when it is released.
          </p>
        </Section>

        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
