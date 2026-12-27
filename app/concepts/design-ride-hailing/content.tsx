import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import { estimate, staleness, type EstimateInput } from "@/lib/sim/ride-hailing";

const rows = (table: React.ReactNode[][]): DataTableRow[] => table.map((cells, i) => ({ key: String(i), cells }));
const fmt = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits });

export const FUNCTIONAL = [
  "A rider sets a pickup point and destination and sees a price estimate and nearby cars on the map.",
  "The rider requests a ride; the system finds a nearby available driver and offers the trip, and the driver accepts or declines.",
  "Both sides see the other's live position and an ETA until pickup, then the trip is tracked to the drop-off.",
  "Either side can cancel; the trip ends with a fare (pricing, including surge, is computed but payments are a follow-up).",
  "Drivers go online and offline; while online their app streams its GPS location.",
];

export const NON_FUNCTIONAL = [
  "Match within a few seconds of the request; the map of nearby cars feels live (seconds old, not minutes).",
  "Never assign one driver to two riders at once, and never create two trips for one tap of “Request”.",
  "Highly available per city: a lost server drops some connections that reconnect, never a city-wide outage.",
  "Location data is high volume and short-lived: the live view may lose an update; trips and fares must not be lost.",
  "Scales by city: load is local, so a busy downtown must not slow a quiet suburb.",
];

export const ESTIMATE_INPUT: EstimateInput = {
  drivers: 1e6,
  reportS: 4,
  updateBytes: 100,
  ridersOnline: 2e6,
  connsPerGateway: 100e3,
  ridesPerDay: 20e6,
  peakFactor: 3,
  indexEntryBytes: 64,
};

export const EST = estimate(ESTIMATE_INPUT);
const NEARBY_REFRESH_S = 5;
export const STALE_4S = staleness(4);

export const ESTIMATES = rows([
  ["Location writes", "1 M online drivers ÷ one update every 4 s", `${fmt(EST.writesPerSec)} / s`],
  ["Location ingress", "× 100 bytes per update (id, lat, lng, heading, speed, time)", `${fmt(EST.ingressMBs)} MB/s`],
  ["Location history", "the same stream kept for a day (upper bound: fleet online all day)", `${fmt(EST.bytesPerDay / 1e12, 1)} TB/day`],
  ["Nearby-cars reads", `2 M riders with the app open, map refreshed every ${NEARBY_REFRESH_S} s`, `${fmt(ESTIMATE_INPUT.ridersOnline / NEARBY_REFRESH_S)} / s`],
  ["Persistent connections", "1 M drivers + 2 M riders", `${fmt(EST.connections / 1e6)} M`],
  ["Connection gateways", "÷ 100,000 connections per server", `${fmt(EST.gateways)} (plus headroom)`],
  ["Ride requests", "20 M rides a day ÷ 86,400 s, peak × 3", `${fmt(EST.avgRidesPerSec)} / s average, ${fmt(EST.peakRidesPerSec)} / s peak`],
  ["Live index size", "1 M drivers × ~64 bytes (id, cell, position, status, time)", `${fmt(EST.indexMB)} MB`],
]);

export const FRAMES = {
  location: `{
  "type": "loc",
  "driverId": "d_7",
  "lat": 40.4183, "lng": -3.7021,
  "heading": 92, "speedMps": 8.1,
  "ts": 1767000000123,
  "status": "available"
}`,
  request: `POST /v1/rides
Idempotency-Key: 4b1f6e0a-9c3d-4f7a-8e21-5d0c7b9a2f64
Content-Type: application/json

{
  "pickup":  { "lat": 40.4168, "lng": -3.7038 },
  "dropoff": { "lat": 40.4300, "lng": -3.6900 },
  "product": "standard",
  "fareQuoteId": "q_91c2"
}

201 Created
{ "rideId": "r_5521", "state": "requested" }`,
  offer: `{
  "type": "offer",
  "offerId": "o_88",
  "rideId": "r_5521",
  "pickup": { "lat": 40.4168, "lng": -3.7038 },
  "etaToPickupS": 240,
  "expiresAt": 1767000015123
}`,
  reply: `{ "type": "offer_reply", "offerId": "o_88", "accept": true }`,
  trip: `{ "type": "trip", "rideId": "r_5521", "state": "arriving",
  "driver": { "lat": 40.4179, "lng": -3.7025 }, "etaS": 180 }`,
};

export const TABLES = rows([
  ["Live driver index (in memory)", "cell id → set of driver ids; driver id → { position, cell, status, ts }", "Answers “who is free near here” in microseconds; rebuilt from the location stream after a crash, so it needs no disk", "Sharded by city or cell; replicated a few ways"],
  ["Driver claim", "driver id → ride id, with a TTL equal to the offer window", "Makes an offer exclusive: only one ride holds a driver at a time", "Same shard as the driver; compare-and-set"],
  ["Trips", "ride id → rider, driver, pickup, drop-off, state, fare, timestamps", "Source of truth for money and support; every state change appended, never lost", "Sharded by ride id (or city); durable, replicated"],
  ["Location history", "(driver id, time) → position, in time-ordered files", "Replay a trip for disputes, fare checks and ETA training; written in bulk", "Streamed through a log to object storage; cold"],
]);

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A taxi dispatcher has a city map divided into numbered squares, with a magnet for each free taxi", stands_for: "the in-memory index of available drivers keyed by grid cell" },
  { analogy: "Every few seconds each taxi radios in its position and the dispatcher moves its magnet", stands_for: "location updates every few seconds, and the index lagging by up to one interval" },
  { analogy: "For a caller, the dispatcher looks at the caller's square, then the squares around it, until a few taxis turn up", stands_for: "ring search over neighbouring cells until K candidates are found" },
  { analogy: "They radio the closest taxi and wait a few seconds for a reply before trying the next one", stands_for: "an offer with an acceptance timeout, then the next candidate" },
  { analogy: "While a taxi is being asked, its magnet is flipped over so a second dispatcher cannot send it elsewhere", stands_for: "the atomic claim on the driver" },
  { analogy: "The booking sheet for each job, filled in step by step", stands_for: "the trip record and its state machine" },
];

export const BOTTLENECKS = rows([
  ["Hot cells downtown", "One cell (or one city shard) carries a stadium's worth of drivers and requests at once", "Smaller cells where density is high (an adaptive quadtree or a finer hex resolution); split a hot city across more shards"],
  ["Write load from location updates", "Hundreds of thousands of writes per second, almost all overwriting the previous one", "Keep the live index in memory only; batch the history to cold storage; send less often while parked or offline"],
  ["Index freshness", "The index is up to one report interval behind the car", "Shorter intervals near pickup; rank by ETA from the last report plus heading; confirm with the driver app's current position on accept"],
  ["Cell and shard borders", "The nearest driver can sit across a cell or shard border", "Ring search keeps scanning while a nearer cell is unscanned; query neighbouring shards in parallel (scatter-gather)"],
  ["Offer latency", "Each decline or timeout adds the whole acceptance window to the rider's wait", "Short windows; rank by acceptance likelihood as well as ETA; batch matching that plans several riders at once"],
  ["Connection gateways", "Millions of persistent sockets; a gateway restart reconnects thousands at once", "Spread reconnects with jittered back-off; keep gateways stateless and route by a session registry"],
]);

export const DECIDE_OPTIONS = ["Square cells (geohash-style)", "Hexagonal cells (H3)", "Quadtree"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "Do you need a cell id that a key-value store or database can index as a plain key or prefix?",
    answers: {
      "Square cells (geohash-style)": "Yes: a geohash string is the key, and a shorter prefix is the parent cell.",
      "Hexagonal cells (H3)": "Yes: a 64-bit H3 index is the key; parents and children come from library functions.",
      "Quadtree": "Not directly: it is an in-memory tree; you key by leaf id and rebuild or rebalance as points move.",
    },
    examples: {
      "Square cells (geohash-style)": "A Redis GEO set (GEOADD / GEOSEARCH), which stores members by a geohash-derived score, for a city-sized courier app.",
      "Hexagonal cells (H3)": "A data warehouse table of trips keyed by H3 cell, grouped to count pickups per hexagon.",
      "Quadtree": "One dispatch server per city holding all its drivers in a tree in RAM.",
    },
  },
  {
    question: "Does the analysis compare a cell with its neighbours (movement, smoothing, demand around a point)?",
    answers: {
      "Square cells (geohash-style)": "Awkward: 8 neighbours at two distances (edge and corner), so rings are squares, not circles.",
      "Hexagonal cells (H3)": "Best fit: 6 neighbours all at one distance, and k-rings approximate circles.",
      "Quadtree": "Possible but uneven: neighbour leaves have different sizes.",
    },
    examples: {
      "Square cells (geohash-style)": "A simple “drivers in this square and the 8 around it” query for a small taxi company.",
      "Hexagonal cells (H3)": "Uber computes surge by measuring supply and demand in hexagons across each city (H3 announcement, 2018).",
      "Quadtree": "A map tile renderer, where neighbour distance does not matter.",
    },
  },
  {
    question: "Is density very uneven (a packed downtown and empty suburbs)?",
    answers: {
      "Square cells (geohash-style)": "One fixed size wastes scans in one place or the other; pick a precision per query.",
      "Hexagonal cells (H3)": "Same, at a chosen resolution; mix resolutions (compacting) for coverage.",
      "Quadtree": "Its strength: leaves split when they fill up, so dense areas get small cells automatically.",
    },
    examples: {
      "Square cells (geohash-style)": "A food-delivery service searching precision 6 in cities and precision 5 in rural areas.",
      "Hexagonal cells (H3)": "Resolution 9 hexagons downtown and resolution 7 for regional supply forecasting.",
      "Quadtree": "A ride app whose downtown leaf holds 50 drivers over a few blocks and a suburb leaf covers several km².",
    },
  },
  {
    question: "How often do points move between cells?",
    answers: {
      "Square cells (geohash-style)": "Every few seconds is fine: recompute the key, move the id between two sets.",
      "Hexagonal cells (H3)": "Same: a constant-time lat/lng → cell, then move the id.",
      "Quadtree": "Costlier: moving points can force splits and merges; many systems rebuild it periodically.",
    },
    examples: {
      "Square cells (geohash-style)": "A scooter fleet updating every 10 s into geohash buckets.",
      "Hexagonal cells (H3)": "Driver pings mapped to an H3 cell on arrival at the location service.",
      "Quadtree": "A restaurant search index over fixed locations, rebuilt nightly.",
    },
  },
];

export const KOTLIN_RING = `data class Cell(val cx: Int, val cy: Int)
data class Candidate(val driverId: Long, val distKm: Double)

class GridIndex(private val cellKm: Double) {
    private val cells = HashMap<Cell, MutableSet<Long>>()       // available drivers per cell
    private val positions = HashMap<Long, Pair<Double, Double>>()

    fun cellOf(x: Double, y: Double) = Cell(floor(x / cellKm).toInt(), floor(y / cellKm).toInt())

    /** Rider's cell, then rings 1, 2, …, until k found and no unscanned cell can be nearer. */
    fun nearest(x: Double, y: Double, k: Int, maxRing: Int = 8): List<Candidate> {
        val at = cellOf(x, y)
        val found = mutableListOf<Candidate>()
        for (r in 0..maxRing) {
            for (cy in at.cy - r..at.cy + r) for (cx in at.cx - r..at.cx + r) {
                if (maxOf(abs(cx - at.cx), abs(cy - at.cy)) != r) continue   // ring r only
                cells[Cell(cx, cy)]?.forEach { id ->
                    val (dx, dy) = positions.getValue(id)
                    found += Candidate(id, hypot(dx - x, dy - y))
                }
            }
            found.sortBy { it.distKm }
            // distance from the rider to the nearest edge of the scanned (2r+1)² block
            val edge = minOf(x - (at.cx - r) * cellKm, (at.cx + r + 1) * cellKm - x,
                             y - (at.cy - r) * cellKm, (at.cy + r + 1) * cellKm - y)
            if (found.size >= k && found[k - 1].distKm <= edge) break
        }
        return found.take(k)
    }
}`;

export const CLAIM = `# claim driver 7 for ride 5521 for the 15 s offer window, only if nobody holds it
SET claim:driver:7 ride:5521 NX PX 15000     # OK → send the offer; (nil) → try the next candidate

# on accept: atomically check we still hold the claim, then assign (Lua runs as one step)
EVAL "if redis.call('GET', KEYS[1]) == ARGV[1] then
        redis.call('SET', KEYS[1], ARGV[1])      -- drop the TTL: the driver is ours
        return 1 else return 0 end" 1 claim:driver:7 ride:5521`;

export const PITFALLS: Pitfall[] = [
  { mistake: "Querying a SQL table with WHERE lat BETWEEN … AND lng BETWEEN … on every request", consequence: "Two range conditions use at most one index well, and 250,000 position updates a second churn it; keep live positions in an in-memory cell index." },
  { mistake: "Stopping the search at the first ring that has K drivers", consequence: "A driver just across the border in the next ring can be nearer than one in the far corner of this ring; keep scanning while a nearer cell is unscanned." },
  { mistake: "Ranking by straight-line distance", consequence: "A driver 300 m away across a river or on the other side of a motorway can be 10 minutes out; rank by road-network ETA." },
  { mistake: "Offering one driver to several riders without a claim", consequence: "Two dispatchers pick the same nearest driver; one rider's accept bounces and they wait a whole extra offer round." },
  { mistake: "A claim without a TTL", consequence: "If the dispatcher crashes mid-offer, the driver stays “offered” forever and never gets another ride." },
  { mistake: "No idempotency key on POST /rides", consequence: "A retry on a flaky mobile network creates a second trip and possibly a second charge." },
  { mistake: "Writing every location update to the trip database", consequence: "The durable store takes hundreds of thousands of writes a second for data that is stale in seconds; stream history to cold storage instead." },
  { mistake: "Sharding the index by driver id", consequence: "Every nearby search must ask every shard; shard by geography (city or cell) so a search touches one shard and its neighbours." },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "The core is a geospatial index of available drivers, kept in memory and keyed by cell, fed by a stream of location updates.",
  "Search the rider's cell and expanding rings of neighbours until K candidates are found and no unscanned cell could be nearer; rank by ETA, not distance.",
  "The report interval trades write load against staleness: drivers ÷ interval writes per second, up to speed × interval metres of drift.",
  "Offer one driver at a time with a timeout, behind an atomic claim with a TTL, so a driver is never offered to two riders at once.",
  "Trips are a durable state machine (requested → offered → accepted → arriving → on trip → completed or cancelled); locations are not.",
  "Shard by geography, expect hot cells downtown, and handle borders by scanning neighbouring cells and shards.",
];
