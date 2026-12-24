/** Text and data for the proximity search page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

const Bad = ({ children }: { children: React.ReactNode }) => <span className="text-flow-failure">{children}</span>;
const Good = ({ children }: { children: React.ReactNode }) => <span className="text-flow-success">{children}</span>;
const Meh = ({ children }: { children: React.ReactNode }) => <span className="text-flow-side">{children}</span>;

export const CITY_ANALOGY: AnalogyItem[] = [
  {
    analogy: "To find a taxi near you, a dispatcher phones every taxi in the city and asks how far away it is",
    stands_for: "the full scan: a distance computation for every point",
  },
  {
    analogy: "The dispatcher has two lists, taxis sorted by how far north they are and taxis sorted by how far east; each list gives a whole strip of the city",
    stands_for: "two B-tree indexes on lat and lng: each range is a band, not a neighbourhood",
  },
  {
    analogy: "The city is cut into numbered postal districts, and a longer postcode names a smaller district inside the shorter one",
    stands_for: "geohash: a cell id where a shared prefix means a containing cell",
  },
  {
    analogy: "Standing on a district’s border, you also ask the districts around you, because the nearest taxi may be just across the street",
    stands_for: "searching the cell plus its 8 neighbours (the edge problem)",
  },
  {
    analogy: "Districts are split again wherever too many taxis crowd in, so downtown has tiny districts and the suburbs a few big ones",
    stands_for: "a quadtree: cells that split at a capacity and adapt to density",
  },
  {
    analogy: "The dispatcher’s board is a whiteboard updated every few seconds, not the city archive",
    stands_for: "keeping moving positions in memory (Redis) rather than the primary database",
  },
];

export const CHAIN_ROWS: DataTableRow[] = [
  row(
    "scan",
    "Scan every point",
    "Haversine distance to every row, keep those ≤ r",
    <Bad key="b">O(n) per query: 1 million drivers means 1 million distance computations for every rider who opens the app</Bad>,
  ),
  row(
    "btree",
    "Bounding box on lat and lng B-trees",
    "WHERE lat BETWEEN … AND lng BETWEEN …",
    <Bad key="b">A B-tree orders one dimension: each range is a band across the whole map, and the database reads the narrower band and filters</Bad>,
  ),
  row(
    "grid",
    "Fixed grid of cells",
    "Bucket points by cell; look up the rider’s cell and its neighbours",
    <Meh key="b">One cell size for all densities: downtown cells hold hundreds, suburban cells nothing; a cell id is two numbers</Meh>,
  ),
  row(
    "geohash",
    "Geohash",
    "Interleave lat/lng bits into one sortable key; prefix = containing cell",
    <Meh key="b">Fixed cell sizes; neighbours can have different prefixes (edge problem); cells stretch with latitude, break at poles and the 180° meridian</Meh>,
  ),
  row(
    "quad",
    "Quadtree",
    "Split a cell into four when it holds more than k points",
    <Meh key="b">Adapts to density, but it is an in-memory tree: rebuild or rebalance on updates, and it lives on one machine</Meh>,
  ),
  row(
    "s2h3",
    "S2 / H3",
    "Hierarchical cells on the sphere (cube faces + Hilbert curve; hexagons)",
    <Good key="b">No pole or antimeridian seams, near-uniform cells; still cells, so you cover a circle with several and filter by distance</Good>,
  ),
  row(
    "rtree",
    "R-tree / GiST in the database",
    "Nested bounding rectangles; any shape, any distance; KNN by index",
    <Good key="b">Exact, general, transactional; costs disk writes and WAL on every update, so not for a million pings a second</Good>,
  ),
];

/** From the Elasticsearch geohash_grid docs (worst case, at the equator). */
export const CELL_SIZE_ROWS: DataTableRow[] = [
  row("4", "4", "39.1 km × 19.5 km", "A metro region"),
  row("5", "5", "4.9 km × 4.9 km", "A district; “drivers within 2–3 km”"),
  row("6", "6", "1.2 km × 609.4 m", "A neighbourhood; “restaurants within 500 m”"),
  row("7", "7", "152.9 m × 152.4 m", "A few blocks"),
  row("8", "8", "38.2 m × 19 m", "A building"),
];

export const REDIS_GEO = `GEOADD drivers:city42 -3.7038 40.4168 driver:17 -3.6990 40.4201 driver:23
GEOSEARCH drivers:city42 FROMLONLAT -3.7010 40.4180 BYRADIUS 2 km ASC COUNT 10 WITHDIST
GEOADD drivers:city42 -3.7001 40.4190 driver:17
ZREM drivers:city42 driver:23`;

export const REDIS_STALE = `GEOADD drivers:city42 -3.7001 40.4190 driver:17
ZADD drivers:city42:seen 1798110000 driver:17
ZRANGEBYSCORE drivers:city42:seen -inf 1798109970
ZREM drivers:city42 driver:9 driver:31
ZREMRANGEBYSCORE drivers:city42:seen -inf 1798109970`;

export const KOTLIN_REDIS = `import java.time.Instant
import org.springframework.data.geo.Distance
import org.springframework.data.geo.Metrics
import org.springframework.data.geo.Point
import org.springframework.data.redis.connection.RedisGeoCommands.GeoSearchCommandArgs
import org.springframework.data.redis.core.StringRedisTemplate
import org.springframework.data.redis.domain.geo.GeoReference
import org.springframework.stereotype.Service

@Service
class DriverLocations(private val redis: StringRedisTemplate) {
    private fun key(cityId: String) = "drivers:$cityId"

    /** Called for every location ping: overwrites the driver's position, O(log n). */
    fun update(cityId: String, driverId: String, lng: Double, lat: Double) {
        redis.opsForGeo().add(key(cityId), Point(lng, lat), driverId)
        redis.opsForZSet().add("\${key(cityId)}:seen", driverId, Instant.now().epochSecond.toDouble())
    }

    /** Nearest first, with distances in km (GEOSEARCH, Redis 6.2+, Spring Data Redis 2.6+). */
    fun nearby(cityId: String, lng: Double, lat: Double, radiusKm: Double, limit: Long): List<Pair<String, Double>> {
        val args = GeoSearchCommandArgs.newGeoSearchArgs().includeDistance().sortAscending().limit(limit)
        val results = redis.opsForGeo()
            .search(key(cityId), GeoReference.fromCoordinate(Point(lng, lat)), Distance(radiusKm, Metrics.KILOMETERS), args)
            ?: return emptyList()
        return results.content.map { it.content.name to it.distance.value }
    }
}`;

export const POSTGIS_SQL = `CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE restaurants (
  id   bigserial PRIMARY KEY,
  name text NOT NULL,
  geog geography(Point, 4326) NOT NULL
);
CREATE INDEX restaurants_geog_gix ON restaurants USING GIST (geog);

INSERT INTO restaurants (name, geog)
VALUES ('Casa Example', ST_SetSRID(ST_MakePoint(-3.7005, 40.4175), 4326)::geography);

-- Within 1 km: distance in metres, on the spheroid by default; the GiST index prunes first
SELECT id, name,
       ST_Distance(geog, ST_SetSRID(ST_MakePoint(-3.7010, 40.4180), 4326)::geography) AS metres
FROM restaurants
WHERE ST_DWithin(geog, ST_SetSRID(ST_MakePoint(-3.7010, 40.4180), 4326)::geography, 1000)
ORDER BY metres;

-- The 5 nearest at any distance: KNN through the same index (<->, true KNN since PostGIS 2.2)
SELECT id, name
FROM restaurants
ORDER BY geog <-> ST_SetSRID(ST_MakePoint(-3.7010, 40.4180), 4326)::geography
LIMIT 5;`;

export const MYSQL_SQL = `CREATE TABLE restaurants (
  id   BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  pt   POINT NOT NULL SRID 4326,
  SPATIAL INDEX (pt)
);

-- WKT for SRID 4326 is read latitude first in MySQL 8+
INSERT INTO restaurants (name, pt) VALUES ('Casa Example', ST_GeomFromText('POINT(40.4175 -3.7005)', 4326));

SELECT name, ST_Distance_Sphere(pt, ST_GeomFromText('POINT(40.4180 -3.7010)', 4326)) AS metres
FROM restaurants
ORDER BY metres
LIMIT 5;`;

export const MONGO_QUERY = `db.restaurants.createIndex({ location: "2dsphere" })

db.restaurants.insertOne({ name: "Casa Example", location: { type: "Point", coordinates: [-3.7005, 40.4175] } })

db.restaurants.find({
  location: {
    $near: {
      $geometry: { type: "Point", coordinates: [-3.7010, 40.4180] },
      $maxDistance: 1000
    }
  }
}).limit(10)`;

export const ES_MAPPING = `PUT /restaurants
{
  "mappings": {
    "properties": {
      "name":     { "type": "text" },
      "location": { "type": "geo_point" }
    }
  }
}`;

export const ES_QUERY = `GET /restaurants/_search
{
  "query": {
    "bool": {
      "must":   { "match": { "name": "pizza" } },
      "filter": { "geo_distance": { "distance": "1km", "location": { "lat": 40.4180, "lon": -3.7010 } } }
    }
  },
  "sort": [
    { "_geo_distance": { "location": { "lat": 40.4180, "lon": -3.7010 }, "order": "asc", "unit": "km" } }
  ]
}`;

export const HAVERSINE_KOTLIN = `import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

const val EARTH_RADIUS_KM = 6371.0088

/** Great-circle distance on a sphere, in km. */
fun haversineKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
    val dLat = Math.toRadians(lat2 - lat1)
    val dLng = Math.toRadians(lng2 - lng1)
    val h = sin(dLat / 2).pow(2) +
        cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLng / 2).pow(2)
    return 2 * EARTH_RADIUS_KM * asin(min(1.0, sqrt(h)))
}`;

/** Computed with the page's own haversine (lib/sim/proximity-search.ts, tested). */
export const DISTANCE_ROWS: DataTableRow[] = [
  row("lng40", "1° of longitude at 40° N", "85.2 km", <Bad key="n">111.2 km (+31%)</Bad>, <Good key="e">85.2 km</Good>),
  row("city40", "(40.00, 0.00) → (40.03, 0.04), about 4.8 km", "4.768 km", <Bad key="n">5.560 km (+17%)</Bad>, <Good key="e">4.768 km</Good>),
  row("city60", "(60.00, 0.00) → (60.05, 0.10) at 60° N", "7.860 km", <Bad key="n">12.432 km (+58%)</Bad>, <Good key="e">7.860 km</Good>),
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "uber",
    "Nearby drivers (Uber, Lyft)",
    "Redis GEO (or H3 cell → driver set) per city, in memory; drivers ping every few seconds; TTL out stale ones",
    "Points move constantly and only the latest position matters; reads and writes are both hot",
  ),
  row(
    "yelp",
    "Nearby restaurants (Yelp, Google Maps)",
    "PostGIS / Elasticsearch geo_point, or a precomputed geohash column; cache popular areas",
    "Places almost never move; queries combine distance with text, rating and opening hours",
  ),
  row(
    "friends",
    "Friends nearby",
    "Location pings into an in-memory store keyed by user; check only your friends’ cells, or pub/sub per cell",
    "Search is over a small friend list, not everyone; privacy and update rate dominate",
  ),
  row(
    "geofence",
    "Geofencing (airport zones, delivery areas)",
    "Polygons in PostGIS / S2 or H3 cell coverings; point-in-polygon on candidates",
    "The query is “which zone contains this point”, not “what is near it”",
  ),
  row(
    "surge",
    "Surge pricing, heat maps",
    "H3 cells at a fixed resolution; count supply and demand per hexagon",
    "Aggregation per cell, and equal neighbour distances make smoothing simple",
  ),
];

export const SYSTEM_TERMS: Term[] = [
  {
    term: "Redis GEO (3.2+)",
    detail:
      "A sorted set whose score is a 52-bit interleaved geohash. GEOSEARCH (6.2+) replaces the deprecated GEORADIUS. Latitudes limited to ±85.05112878°.",
  },
  {
    term: "PostGIS",
    detail: "geography(Point, 4326) with a GiST index (an R-tree on top of GiST); ST_DWithin in metres, <-> for KNN.",
  },
  {
    term: "MySQL 8.4",
    detail: "SPATIAL INDEX is an R-tree on InnoDB; the column must be NOT NULL and SRID-restricted for the optimizer to use it.",
  },
  {
    term: "MongoDB",
    detail: "2dsphere index (version 4 by default from 8.3); $near with a GeoJSON point sorts by distance, $maxDistance in metres, longitude first.",
  },
  {
    term: "Elasticsearch",
    detail: "geo_point fields (Lucene LatLonPoint, a BKD tree); geo_distance filter with arc distance by default; _geo_distance sort.",
  },
  {
    term: "Uber H3 / Google S2",
    detail: "Cell libraries, not databases: you compute cell ids and store them in any key-value store or column.",
  },
];

export const DECIDE_OPTIONS = ["Geohash (Redis / DB column)", "Quadtree (in memory)", "S2 / H3 cells", "PostGIS / MySQL R-tree (GiST)"];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How uneven is the density?",
    answers: {
      "Geohash (Redis / DB column)": "Fine when one precision suits most queries; dense cells just hold more members",
      "Quadtree (in memory)": "Very uneven: cells shrink where points crowd and stay large where they don’t",
      "S2 / H3 cells": "Pick a level/resolution per use, or cover a region with mixed levels (S2)",
      "PostGIS / MySQL R-tree (GiST)": "Handles any distribution: the tree’s rectangles follow the data",
    },
    examples: {
      "Geohash (Redis / DB column)": "A food-delivery app in one dense city queries 2 km around each customer",
      "Quadtree (in memory)": "A national map where Manhattan has thousands of places per km² and Wyoming a handful",
      "S2 / H3 cells": "A ride app counts drivers per H3 resolution-8 hexagon in every city it serves",
      "PostGIS / MySQL R-tree (GiST)": "A property site with listings clustered in cities and sparse in the countryside",
    },
  },
  {
    question: "Do the points move?",
    answers: {
      "Geohash (Redis / DB column)": "Yes, in Redis: an update is a GEOADD that overwrites one sorted-set score, O(log n)",
      "Quadtree (in memory)": "Possible but awkward: delete + reinsert, splits and merges; often rebuilt periodically",
      "S2 / H3 cells": "Yes: recompute the cell id and move the member between per-cell sets when it changes",
      "PostGIS / MySQL R-tree (GiST)": "Rarely: every update is a disk write, a WAL record and an index change",
    },
    examples: {
      "Geohash (Redis / DB column)": "Drivers ping every 4 s; each ping is one GEOADD to the city’s key",
      "Quadtree (in memory)": "Static restaurant locations loaded into a quadtree at service start and rebuilt nightly",
      "S2 / H3 cells": "A courier crosses into a new hexagon and is moved from one cell’s set to the next",
      "PostGIS / MySQL R-tree (GiST)": "A store locator whose 5,000 shops change a few times a week",
    },
  },
  {
    question: "Radius search or k nearest?",
    answers: {
      "Geohash (Redis / DB column)": "Radius, natively (GEOSEARCH BYRADIUS); k nearest by COUNT k inside a radius, widening if too few",
      "Quadtree (in memory)": "Both: range query, or best-first search over nodes for exact k nearest",
      "S2 / H3 cells": "Radius as a covering or gridDisk(k) rings; k nearest by growing rings until k found",
      "PostGIS / MySQL R-tree (GiST)": "Both: ST_DWithin for radius, ORDER BY <-> LIMIT k for exact KNN",
    },
    examples: {
      "Geohash (Redis / DB column)": "“Drivers within 3 km, nearest 10” for a ride request",
      "Quadtree (in memory)": "“The 20 nearest restaurants, however far” in a sparse rural area",
      "S2 / H3 cells": "“Couriers within 2 rings of the pickup hexagon”",
      "PostGIS / MySQL R-tree (GiST)": "“The 5 nearest hospitals” from an emergency-services map",
    },
  },
  {
    question: "What does the stack already have?",
    answers: {
      "Geohash (Redis / DB column)": "Redis, or any database with a B-tree on a geohash string column",
      "Quadtree (in memory)": "A service that can hold the data in its own memory",
      "S2 / H3 cells": "Any key-value store; the library runs in the application",
      "PostGIS / MySQL R-tree (GiST)": "PostgreSQL or MySQL already holding the places",
    },
    examples: {
      "Geohash (Redis / DB column)": "A team already running Redis for sessions adds a GEO key per city",
      "Quadtree (in memory)": "A game server tracks players on a map inside one process",
      "S2 / H3 cells": "Cell ids stored in Cassandra or DynamoDB as the partition key",
      "PostGIS / MySQL R-tree (GiST)": "A Django or Spring app on PostgreSQL adds a geography column and a GiST index",
    },
  },
  {
    question: "Precision near borders, poles and the 180° meridian?",
    answers: {
      "Geohash (Redis / DB column)": "Always search the 8 neighbours; cells shrink east-west with latitude; seams at the poles and 180°",
      "Quadtree (in memory)": "Same lat/lng-rectangle issues if built on raw degrees; fine on a projected city",
      "S2 / H3 cells": "Built on the sphere: no seams, near-uniform cells (H3 has 12 pentagons per resolution)",
      "PostGIS / MySQL R-tree (GiST)": "Exact: geography distances on the spheroid, antimeridian handled",
    },
    examples: {
      "Geohash (Redis / DB column)": "A city service at 40° N: cells are fine; a fleet in Svalbard is not",
      "Quadtree (in memory)": "A delivery zone map of one city drawn on a local projection",
      "S2 / H3 cells": "Global shipping or flight tracking across the Pacific dateline",
      "PostGIS / MySQL R-tree (GiST)": "Fiji, which straddles 180°, querying “places within 50 km”",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Searching only the rider’s own geohash cell",
    consequence:
      "A driver 100 m away across the cell edge has a different prefix and is never seen. Always search the cell and its 8 neighbours, then filter by real distance.",
  },
  {
    mistake: "Picking a geohash precision smaller than the radius",
    consequence: "The 3×3 block no longer covers the circle and matches go missing. Choose the precision from the radius (Redis does this for you).",
  },
  {
    mistake: "Returning everything in the cells without a distance check",
    consequence: "The 3×3 block is a square up to 3 cells wide; its corners are far outside the circle. Cells are a candidate filter, not the answer.",
  },
  {
    mistake: "Pythagoras on raw latitude and longitude",
    consequence: "A degree of longitude shrinks with cos(latitude): at 40° N an east-west distance comes out 31% too long. Use haversine, or scale longitude by cos(lat).",
  },
  {
    mistake: "Swapping latitude and longitude",
    consequence:
      "Redis, GeoJSON (MongoDB) and PostGIS’s ST_MakePoint take longitude first; MySQL 8+ reads WKT for SRID 4326 latitude first, and Elasticsearch takes a named { lat, lon } object or a [lon, lat] array. Swapped points land in the wrong continent or fail validation.",
  },
  {
    mistake: "Writing every GPS ping to the primary database",
    consequence:
      "Hundreds of thousands of writes a second, each a WAL record and an index update, for a value that is stale in 4 seconds. Keep live positions in memory and persist trails asynchronously.",
  },
  {
    mistake: "Never removing drivers who went offline",
    consequence: "A sorted-set member has no TTL of its own, so a phone that lost signal stays “nearby” forever. Track last-seen times and evict.",
  },
  {
    mistake: "Promising an ETA from straight-line distance",
    consequence: "A driver 300 m away across a river or a motorway may be 15 minutes by road. Proximity search finds candidates; a routing engine ranks them.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "A normal index orders one dimension. Proximity search needs a key where nearby in 2D means nearby in the index: cells, space-filling curves or nested rectangles.",
  "Geohash interleaves latitude and longitude bits into one string; a shared prefix means the same containing cell, but nearby points can have different prefixes, so search the cell plus its 8 neighbours.",
  "Pick the cell size from the radius, then filter candidates by real distance: cells are a coarse filter, haversine is the answer.",
  "Quadtrees split where points crowd, so dense downtowns get small cells; they are in-memory structures that are costly to update and live on one machine.",
  "S2 (cube faces + Hilbert curve) and H3 (hexagons, one neighbour distance) are cell systems on the sphere, without geohash’s seams; R-trees (PostGIS GiST, MySQL SPATIAL) give exact radius and KNN queries inside the database.",
  "For moving drivers, keep positions in memory (Redis GEO per city or cell), evict stale ones, and don’t write every ping to the primary database. Straight-line distance finds candidates; road ETA is a routing problem.",
];
