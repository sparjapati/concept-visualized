import type { Metadata } from "next";
import Link from "next/link";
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
import { TermList } from "@/components/concept/term-list";
import { GeohashBits } from "@/components/sims/proximity-search/geohash-bits";
import { NeighbourShapes } from "@/components/sims/proximity-search/neighbour-shapes";
import { ProximitySim } from "@/components/sims/proximity-search/proximity-sim";
import { ProximityProvider, ShowMeProximity } from "@/components/sims/proximity-search/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { PRESETS, SearchConfig } from "@/lib/sim/proximity-search";
import {
  CELL_SIZE_ROWS,
  CHAIN_ROWS,
  CITY_ANALOGY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DISTANCE_ROWS,
  ES_MAPPING,
  ES_QUERY,
  HAVERSINE_KOTLIN,
  INTERVIEW_ROWS,
  KOTLIN_REDIS,
  MONGO_QUERY,
  MYSQL_SQL,
  PITFALLS,
  POSTGIS_SQL,
  REDIS_GEO,
  REDIS_STALE,
  SYSTEM_TERMS,
  TAKEAWAYS,
} from "./content";

const SLUG = "proximity-search";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ preset, patch, children }: { preset: keyof typeof PRESETS; patch?: Partial<SearchConfig>; children: React.ReactNode }) {
  return <ShowMeProximity action={{ type: "demo", preset, patch }}>{children}</ShowMeProximity>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a published concept page. */
function P({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <Link href={`/concepts/${slug}/`} className={link}>
      {children}
    </Link>
  );
}

export default function ProximitySearchPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ProximityProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ProximitySim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: what’s near me?">
              <p>
                “Show drivers within 2 km of the rider”, “restaurants open near me”, “friends nearby”: every one of these is a{" "}
                <strong>proximity search</strong>. Given a point and a radius (or a count k), return the stored points closest to it.
                It looks like a filter, but an ordinary index can’t answer it well, because an ordinary index sorts by{" "}
                <strong>one</strong> value and “near” is about two.
              </p>
              <p>
                Every technique on this page answers the same question: how do you turn a 2D position into keys such that points near
                each other on the map end up near each other in the index? Each step below exists because the one before it fell short.
              </p>
              <DataTable columns={["Approach", "How it finds nearby points", "What goes wrong"]} rows={CHAIN_ROWS} />
              <Analogy items={CITY_ANALOGY} />
              <p>
                The sim is an illustrative 10 × 8 km city with 300 drivers: a dense downtown, a second hub and sparse suburbs. Drag the
                orange rider, set a radius, and switch the index. The counters say how many drivers the index made us check, how many are
                really within the radius, and how many it missed.
              </p>
            </Section>

            <Section id="scan-and-btree" title="Scanning, then a bounding box on two B-trees">
              <p>
                The first version computes the distance from the rider to every driver and keeps those within the radius. It is always
                correct and always costs O(n): with 300 drivers that is 300 distance computations per search; with a million drivers and
                thousands of riders opening the app every second, it is hopeless.
              </p>
              <Row>
                <Show preset="downtown" patch={{ index: "scan" }}>
                  Show me: scan downtown
                </Show>
              </Row>
              <p>
                The obvious fix is a <P slug="database-indexing">B-tree index</P> on each column and a bounding box:{" "}
                <code>WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?</code>. The limitation is that a B-tree orders one value. The
                latitude range is a <strong>band</strong> right across the city, and so is the longitude range. The database typically
                range-scans one index (the narrower band) and filters the other condition row by row; combining both indexes (a bitmap
                AND in PostgreSQL) still reads both bands first. Downtown, with a 500 m radius, the bands hold 106 and 87 drivers, the box
                46, and only 40 are in the circle.
              </p>
              <Row>
                <Show preset="downtown" patch={{ index: "btree" }}>
                  Show me: the two bands
                </Show>
              </Row>
              <p>
                What we want is a single key that keeps nearby points together, so one range read covers a neighbourhood rather than a
                strip. The first answer is a <strong>grid</strong>: cut the map into cells and store each point under its cell id. A
                fixed grid fixes the band problem, but a cell id is still two numbers (row, column), and one cell size can’t suit both
                downtown and the suburbs. Geohash solves the first of those problems.
              </p>
            </Section>

            <Section id="geohash" title="Geohash: two dimensions in one string">
              <p>
                Geohash (Gustavo Niemeyer, 2008) builds a hierarchical grid out of bits. Start with the whole world. The first bit says
                whether the point is in the east or west half of the longitude range; the second bit halves the latitude range; then
                longitude again, alternating. Every five bits become one character of a base32 alphabet (<code>0–9</code> and{" "}
                <code>b–z</code> without <code>a</code>, <code>i</code>, <code>l</code>, <code>o</code>). More characters mean a smaller
                cell.
              </p>
              <GeohashBits />
              <p>
                Interleaving the bits traces a Z-shaped (Morton) curve through the grid, and it gives two useful properties.{" "}
                <strong>A longer hash is a cell inside every shorter prefix of it</strong>, so “all points in this cell” is a prefix
                match, which is a range scan on an ordinary B-tree over a string column, or a score range in a sorted set. And
                because the key is one value, nearby points usually sort close together.
              </p>
              <DataTable columns={["Length", "Cell (at the equator)", "Roughly"]} rows={CELL_SIZE_ROWS} />
              <p>
                In the sim, geohash shows the rider’s precision-6 cell and its 8 neighbours. Downtown, the 9 cells hold 136 drivers,
                each then checked by real distance; 40 are within 500 m. In the far suburb the same 9 cells hold a single driver.
              </p>
              <Row>
                <Show preset="downtown">Show me: geohash downtown</Show>
                <Show preset="suburb">Show me: the suburb</Show>
              </Row>

              <SubHeading>The edge problem: search the 8 neighbours</SubHeading>
              <p>
                The reverse of “shared prefix means close” isn’t true: <strong>two points can be metres apart and have different
                prefixes</strong>, because a cell boundary runs between them. At the equator and the Greenwich meridian the hashes share
                no prefix at all. So searching only the rider’s own cell misses drivers just across the line. In the preset below the
                rider stands 60 m from the east edge of their cell, which happens to be empty; two drivers within 500 m are in the next
                cells and are missed.
              </p>
              <Row>
                <Show preset="edge">Show me: own cell only</Show>
                <Show preset="edge" patch={{ scope: "block" }}>
                  Show me: cell + 8 neighbours
                </Show>
              </Row>
              <p>
                The fix is standard: compute the rider’s cell at a precision whose cells are at least as large as the radius, take it and
                its 8 neighbours (9 prefix ranges), and filter the candidates by real distance. The precision matters: with
                ~150 m cells (precision 7) and a 1 km radius, the 3×3 block covers a fraction of the circle and misses 100 of 111
                drivers. With ~4 km cells (precision 5) nothing is missed, but 262 drivers are checked for 40 matches.
              </p>
              <Row>
                <Show preset="downtown" patch={{ precision: 7, radiusKm: 1 }}>
                  Show me: cells too small
                </Show>
                <Show preset="downtown" patch={{ precision: 5 }}>
                  Show me: cells too big
                </Show>
              </Row>
              <Callout>
                Geohash cells are rectangles in degrees, so they are not uniform on the ground. A degree of longitude shrinks with
                cos(latitude): at 40° N a precision-6 cell is about 0.93 × 0.61 km instead of 1.2 × 0.61 km. Near the poles cells become
                slivers, and across the 180° meridian neighbouring points get unrelated hashes.
              </Callout>

              <SubHeading>Redis GEO is a geohash in a sorted set</SubHeading>
              <p>
                Redis (since 3.2) stores geo data as an ordinary sorted set: <code>GEOADD</code> interleaves the latitude and longitude
                bits into a <strong>52-bit integer</strong> and uses it as the member’s score (a double holds 52 bits exactly). A radius
                or box query computes the 1 + 8 areas needed to cover the shape, turns each into a score range by dropping low bits, reads
                those ranges and discards points outside the shape: exactly the “cell plus 8 neighbours” above, with the cell size
                chosen from the radius. <code>GEOSEARCH</code> (6.2+) replaces the deprecated <code>GEORADIUS</code>; there is no{" "}
                <code>GEODEL</code> because <code>ZREM</code> removes a member. Redis computes distances with haversine on a sphere
                (its docs put the worst-case error at 0.5%) and rejects latitudes beyond ±85.05112878°.
              </p>
              <CodeBlock language="redis" caption="Add drivers (longitude first), search 2 km nearest-first, move one, remove one" code={REDIS_GEO} />
            </Section>

            <Section id="quadtree" title="Quadtree: cells that adapt to density">
              <p>
                Geohash (and any fixed grid) has one cell size per query. Downtown, a precision-6 block holds 136 drivers; in the suburbs
                the same block holds one, and if the rider needs the 10 nearest you must widen to coarser cells and try again. Real
                cities are uneven: the cell size that suits downtown is wrong everywhere else.
              </p>
              <p>
                A <strong>quadtree</strong> lets the data choose the cell size. Start with one cell covering the map. When a cell holds
                more than a capacity of points, split it into four equal quadrants and push its points down. Dense areas end up as deep
                trees of tiny cells; empty areas stay as one big leaf. A query walks down from the root and only enters nodes whose
                rectangle touches the search circle, then checks the points in the leaves it reaches. (Finkel and Bentley’s 1974 quadtree
                split at the data points themselves; splitting cells into equal quadrants with a bucket capacity, as here, is the
                point-region variant most interview answers mean.)
              </p>
              <Row>
                <Show preset="downtown" patch={{ index: "quadtree" }}>
                  Show me: quadtree downtown
                </Show>
                <Show preset="suburb" patch={{ index: "quadtree" }}>
                  Show me: the suburb
                </Show>
              </Row>
              <p>
                With capacity 8 the 300 drivers make 103 leaves, five levels deep downtown and two in the suburbs. Downtown the query
                visits 34 nodes and checks 66 drivers for the 40 matches, about half of geohash’s 136, because the leaves near the circle
                are small. Lower the capacity and the tree gets deeper (more nodes visited, fewer points checked); raise it and you approach
                a coarse grid.
              </p>
              <Row>
                <Show preset="downtown" patch={{ index: "quadtree", capacity: 2 }}>
                  Show me: capacity 2
                </Show>
                <Show preset="downtown" patch={{ index: "quadtree", capacity: 32 }}>
                  Show me: capacity 32
                </Show>
              </Row>
              <p>
                The cost is that a quadtree is an <strong>in-memory pointer structure</strong>. Moving a point means deleting and
                reinserting it, maybe splitting one cell and merging another; many systems instead rebuild the tree periodically from a
                snapshot. It lives in one process, so scaling means a full copy per server (fine for static places that fit in memory) or
                partitioning the world yourself. It is a good fit for “nearby
                restaurants”, an awkward one for a million drivers moving every few seconds. Exact k-nearest search is natural: visit
                nodes in order of their distance to the rider (best-first) until k points are closer than the next node.
              </p>
            </Section>

            <Section id="s2-h3" title="S2 and H3: cells on the sphere">
              <p>
                Geohash and a quadtree on raw degrees share a flaw: they cut a rectangle of latitude and longitude, which is a distorted
                picture of a sphere. Cells shrink east-west towards the poles, the poles themselves are degenerate, and the 180° meridian
                is a seam where neighbours get unrelated keys. Two libraries put the cells on the sphere instead.
              </p>
              <p>
                <strong>S2</strong> (Google) projects the Earth onto the six faces of a cube and divides each face as a quadtree, giving 31
                levels (0 = a whole face, 30 ≈ 1 cm). Cells are numbered along a <strong>Hilbert curve</strong>, which unlike geohash’s
                Z-curve never jumps: consecutive ids are always adjacent cells, and the six face curves join into one loop around the
                sphere. A cell id is a 64-bit integer (3 bits of face, then 2 bits per level), so a range of ids is a region. To search a
                circle, a <em>region coverer</em> returns a handful of cells of mixed levels that cover it, each a range scan.
                MongoDB’s <code>2dsphere</code> index uses S2 cells (its code works with <code>S2CellId</code>s): its{" "}
                <code>coarsestIndexedLevel</code> and <code>finestIndexedLevel</code> options are cell levels, and points are indexed at the finest one.
              </p>
              <p>
                <strong>H3</strong> (Uber, open-sourced in 2018) tiles the sphere with <strong>hexagons</strong>: 16 resolutions (0–15),
                122 base cells, each resolution about 7× finer than the last. A resolution-8 hexagon averages 0.74 km² with 0.53 km edges;
                resolution 9 averages 0.105 km² with 0.20 km edges. A sphere can’t be tiled with hexagons alone, so each resolution has
                exactly 12 pentagons, placed over the oceans. Uber chose hexagons because a hexagon’s neighbours are all the same distance
                from its centre, while a square has two distances (edge and corner); Uber computes surge pricing from supply and demand
                per hexagon. <code>gridDisk(cell, k)</code> (named <code>kRing</code> before H3 v4) returns every cell within k steps,
                the hexagonal version of “cell plus neighbours”.
              </p>
              <NeighbourShapes />
              <p>
                Both are libraries, not databases. You compute cell ids in the application and store them wherever you like: as a
                partition key in a key-value store, a sorted-set score, or an indexed column. The search is still “cover the circle with
                cells, read them, filter by distance”, so the edge lesson from geohash still applies.
              </p>
            </Section>

            <Section id="r-trees" title="R-trees and GiST: spatial indexes inside the database">
              <p>
                Cells handle points. Places are often shapes: delivery zones, parks, country borders. The <strong>R-tree</strong>{" "}
                (Guttman, 1984) indexes shapes by their <strong>minimum bounding rectangles</strong>. Like a B-tree it is balanced and
                page-oriented, but each node holds rectangles that cover its children, and sibling rectangles may overlap. A query
                descends into every child whose rectangle intersects the search area. Because the rectangles follow the data, it adapts to
                density like a quadtree, but it is a disk structure with logging and transactions.
              </p>
              <p>
                <strong>PostGIS</strong> uses an R-tree implemented on top of PostgreSQL’s GiST framework. With a{" "}
                <code>geography</code> column, <code>ST_DWithin</code> takes metres and measures on the spheroid by default (
                <code>use_spheroid = true</code>; pass false for the faster sphere), and its bounding-box test uses the index. For “k
                nearest at any distance”, <code>ORDER BY geog &lt;-&gt; point LIMIT k</code> walks the index in distance order (true KNN
                since PostGIS 2.2; on geography it is sphere distance).
              </p>
              <CodeBlock language="sql" caption="PostGIS: geography column, GiST index, radius and KNN" code={POSTGIS_SQL} />
              <p>
                <strong>MySQL 8.4</strong> creates an R-tree for a <code>SPATIAL INDEX</code> on InnoDB; the column must be{" "}
                <code>NOT NULL</code> and SRID-restricted for the optimizer to use it. <code>ST_Distance_Sphere</code> returns metres
                on a sphere. Note the axis order: for SRID 4326 MySQL reads WKT as latitude first. A distance computed per row, as in this
                snippet, doesn’t use the index; for that the query needs a spatial relation such as <code>MBRContains</code> or{" "}
                <code>ST_Within</code> against a shape.
              </p>
              <CodeBlock language="sql" caption="MySQL 8.4: SRID-restricted POINT with a SPATIAL (R-tree) index" code={MYSQL_SQL} />
              <p>
                <strong>MongoDB</strong>: a <code>2dsphere</code> index (version 4 by default from MongoDB 8.3) and <code>$near</code>{" "}
                with a GeoJSON point return documents nearest first; <code>$maxDistance</code> is in metres and coordinates are{" "}
                <code>[longitude, latitude]</code>.
              </p>
              <CodeBlock language="javascript" caption="MongoDB shell: 2dsphere index and $near within 1 km" code={MONGO_QUERY} />
              <p>
                <strong>Elasticsearch</strong> indexes a <code>geo_point</code> as a Lucene <code>LatLonPoint</code> (a BKD tree) and
                can combine distance with full-text relevance in one query; <code>geo_distance</code> uses arc distance by default (
                <code>plane</code> is faster but inaccurate over long distances and near the poles). See{" "}
                <P slug="search-inverted-index">search and inverted indexes</P> for the text side.
              </p>
              <CodeBlock language="json" caption="Elasticsearch: geo_point mapping" code={ES_MAPPING} />
              <CodeBlock language="json" caption="Elasticsearch: “pizza” within 1 km, nearest first" code={ES_QUERY} />
              <TermList items={SYSTEM_TERMS} columns={2} />
            </Section>

            <Section id="moving-points" title="Moving points: drivers that never sit still">
              <p>
                Restaurants move once a decade; drivers move all the time. A driver app typically reports its location every few seconds,
                so the write rate is (online drivers) ÷ (ping interval): 500,000 online drivers pinging every 4 s is 125,000 writes a
                second, before a single rider searches (illustrative numbers; <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-the-envelope estimation</ConceptLink>{" "}
                walks through this kind of sum). Each write replaces a value that will be stale in 4 seconds.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Keep live positions in memory.</strong> A Redis GEO key per city (or per coarse cell) takes a ping as one{" "}
                    <code>GEOADD</code>: an O(log n) overwrite of the member’s score. Redis runs commands on one thread (see{" "}
                    <P slug="redis-single-threaded">why Redis is single-threaded</P>), which is fast enough for this kind of small update.
                  </>,
                  <>
                    <strong>Don’t write every ping to the primary database.</strong> Each would be a row update, a WAL record and an index
                    change for a value nobody will query in a minute. Persist what you need later (the trip’s route, for billing and
                    disputes) asynchronously and at a lower rate, e.g. batched through a log such as Kafka.
                  </>,
                  <>
                    <strong>Shard by geography.</strong> In Redis Cluster a key lives on one shard, so one global key would put every
                    driver on one node. Use a key per city, or per geohash-4/5 or H3 cell for big cities, and have the query read the keys
                    its covering cells name. Cells are also a natural partition key elsewhere (see{" "}
                    <P slug="database-scaling">database scaling</P> and <P slug="consistent-hashing">consistent hashing</P> for spreading
                    keys over nodes).
                  </>,
                  <>
                    <strong>Expire stale drivers.</strong> A sorted-set member has no TTL of its own (<code>EXPIRE</code> applies to a whole
                    key), so a driver whose phone lost signal would stay “nearby” forever. Keep a second sorted set of last-seen
                    timestamps and evict members older than, say, 30 s; or write to time-bucketed keys (one per minute) that expire whole,
                    and search the current and previous bucket.
                  </>,
                  <>
                    <strong>Push positions to riders</strong> watching the map over a WebSocket or SSE channel per trip or per cell, not by
                    polling the index (see <P slug="real-time-updates">real-time updates</P>).
                  </>,
                ]}
              />
              <CodeBlock
                language="redis"
                caption="Last-seen eviction: 1798110000 = 2026-12-24 11:00:00 UTC; drop anyone not seen since 1798109970 (10:59:30)"
                code={REDIS_STALE}
              />
              <CodeBlock language="kotlin" caption="Spring Data Redis: record a ping, search nearby drivers" code={KOTLIN_REDIS} />
            </Section>

            <Section id="distance" title="Distance: haversine, flat shortcuts and roads">
              <p>
                Every index above only produces <strong>candidates</strong>; the final filter is a distance. The usual choice is the{" "}
                <strong>haversine</strong> formula: great-circle distance on a sphere of radius about 6,371 km. Treating the Earth as a
                sphere is off by up to about 0.5% against the real ellipsoid (Redis’s documented worst case), which is irrelevant for
                “drivers within 2 km”; PostGIS’s geography type uses the spheroid by default when it matters.
              </p>
              <CodeBlock language="kotlin" caption="Haversine distance" code={HAVERSINE_KOTLIN} />
              <p>
                The tempting shortcut is Pythagoras on raw degrees. It is wrong because a degree of longitude is 111 km only at the
                equator and shrinks with cos(latitude). Scaling longitude by cos(latitude) first (the equirectangular approximation)
                is accurate to well under 0.01% at city scale and cheaper than haversine, so it is a fine pre-filter.
              </p>
              <DataTable columns={["Pair of points", "Haversine", "Pythagoras on degrees", "Lng scaled by cos(lat)"]} rows={DISTANCE_ROWS} />
              <Callout tone="side">
                Straight-line distance is not travel time. A driver 300 m away on the other side of a river or a motorway can be 15
                minutes by road. Routing and ETA are a different problem, solved on a road graph by a routing engine. The usual design is
                both: proximity search returns the nearest few dozen candidates cheaply, and the routing service ranks only those by ETA.
              </Callout>
            </Section>

            <Section id="in-interviews" title="Where it comes up in interviews">
              <DataTable columns={["Question", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
              <p>
                Say which kind of data you have (moving or static points), the query (radius or k nearest), the cell size and why, that
                you search neighbours and filter by real distance, and how stale positions disappear. Popular static queries (“coffee near
                the station”) cache well by cell id (see <P slug="caching-fundamentals">caching fundamentals</P>); live driver positions
                don’t.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Moving points at high write rates: geohash cells in memory (Redis GEO) or H3 cells, sharded by city or cell. Static places
              with rich filters: an R-tree in the database you already run (PostGIS, MySQL, MongoDB, Elasticsearch). A quadtree when you
              own the process and the density is very uneven. Whatever the index, search the neighbouring cells and filter by real
              distance.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <P slug="database-indexing">Database indexing</P>: B-trees, and why one sorted dimension can’t answer a 2D question.
                </>,
                <>
                  <P slug="redis-single-threaded">Redis single-threaded</P>: why a GEO key per city absorbs pings cheaply, and why one
                  huge key is a hot spot.
                </>,
                <>
                  <P slug="database-scaling">Database scaling</P> and <P slug="consistent-hashing">consistent hashing</P>: sharding
                  positions by city or cell.
                </>,
                <>
                  <P slug="search-inverted-index">Search and inverted indexes</P>: combining a geo filter with text relevance in
                  Elasticsearch.
                </>,
                <>
                  <P slug="real-time-updates">Real-time updates</P>: streaming live driver positions to the rider’s map.
                </>,
                <>
                  <P slug="caching-fundamentals">Caching fundamentals</P>: caching static “near me” results by cell id.
                </>,
                <>
                  <ConceptLink slug="back-of-envelope-estimation" className={link}>
                    Back-of-the-envelope estimation
                  </ConceptLink>
                  : sizing the ping rate and memory for the driver index.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="gh" href="https://en.wikipedia.org/wiki/Geohash" {...ext}>
                  Geohash (Wikipedia): Niemeyer 2008, base32 alphabet, the “ezs42” example, edge cases at the equator, poles and 180°
                </a>,
                <a key="ghes" href="https://www.elastic.co/docs/reference/aggregations/search-aggregations-bucket-geohashgrid-aggregation" {...ext}>
                  Elasticsearch docs: geohash_grid aggregation (cell sizes by precision)
                </a>,
                <a key="geoadd" href="https://redis.io/docs/latest/commands/geoadd/" {...ext}>
                  Redis docs: GEOADD (sorted set, 52-bit geohash, 1 + 8 areas, latitude limits, haversine and 0.5% error)
                </a>,
                <a key="geosearch" href="https://redis.io/docs/latest/commands/geosearch/" {...ext}>
                  Redis docs: GEOSEARCH (6.2+, replaces GEORADIUS, COUNT ANY, complexity)
                </a>,
                <a key="dwithin" href="https://postgis.net/docs/ST_DWithin.html" {...ext}>
                  PostGIS docs: ST_DWithin (geography in metres, use_spheroid default true, index use)
                </a>,
                <a key="pgdb" href="https://postgis.net/docs/using_postgis_dbmanagement.html" {...ext}>
                  PostGIS docs: geography type, GiST index, R-tree on top of GiST
                </a>,
                <a key="knn" href="https://postgis.net/docs/geometry_distance_knn.html" {...ext}>
                  PostGIS docs: the &lt;-&gt; KNN operator (index-assisted since 2.2; sphere for geography)
                </a>,
                <a key="mysqlidx" href="https://dev.mysql.com/doc/refman/8.4/en/creating-spatial-indexes.html" {...ext}>
                  MySQL 8.4 manual: Creating spatial indexes (R-tree, NOT NULL, SRID)
                </a>,
                <a key="mysqlsph" href="https://dev.mysql.com/doc/refman/8.4/en/spatial-convenience-functions.html" {...ext}>
                  MySQL 8.4 manual: ST_Distance_Sphere
                </a>,
                <a key="mongo2d" href="https://www.mongodb.com/docs/manual/core/indexes/index-types/geospatial/2dsphere/" {...ext}>
                  MongoDB docs: 2dsphere indexes (version 4 default from 8.3, granularity levels)
                </a>,
                <a key="mongos2" href="https://jira.mongodb.org/browse/SERVER-19072" {...ext}>
                  MongoDB SERVER-19072: more compact 2dsphere index format (2dsphere keys are S2CellIds)
                </a>,
                <a key="mongonear" href="https://www.mongodb.com/docs/manual/reference/operator/query/near/" {...ext}>
                  MongoDB docs: $near (metres, nearest first, longitude first)
                </a>,
                <a key="esgd" href="https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-geo-distance-query" {...ext}>
                  Elasticsearch docs: geo_distance query (arc vs plane)
                </a>,
                <a key="lucene" href="https://lucene.apache.org/core/10_3_0/core/org/apache/lucene/document/LatLonPoint.html" {...ext}>
                  Lucene 10.3 javadoc: LatLonPoint (BKD tree, encoding precision)
                </a>,
                <a key="h3res" href="https://h3geo.org/docs/core-library/restable/" {...ext}>
                  H3 docs: resolution table (16 resolutions, 122 base cells, 12 pentagons, cell areas and edges)
                </a>,
                <a key="h3blog" href="https://www.uber.com/blog/h3/" {...ext}>
                  Uber Engineering: H3, Uber’s hexagonal hierarchical spatial index (one neighbour distance, surge per hexagon)
                </a>,
                <a key="s2" href="http://s2geometry.io/devguide/s2cell_hierarchy" {...ext}>
                  S2 Geometry: S2 cell hierarchy (cube faces, Hilbert curve, levels 0–30, 64-bit ids)
                </a>,
                <span key="fb">Finkel and Bentley (1974), Quad trees: a data structure for retrieval on composite keys, Acta Informatica 4</span>,
                <span key="gut">Guttman (1984), R-trees: a dynamic index structure for spatial searching, SIGMOD ’84</span>,
                <a key="sdr" href="https://docs.spring.io/spring-data/redis/reference/api/java/org/springframework/data/redis/core/GeoOperations.html" {...ext}>
                  Spring Data Redis javadoc: GeoOperations (add, search with GeoReference, 2.6+)
                </a>,
              ]}
            />
          </Section>
        </div>
      </ProximityProvider>
    </ConceptPage>
  );
}
