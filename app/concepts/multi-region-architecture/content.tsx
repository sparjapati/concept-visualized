import type { DecisionRow } from "@/components/concept/decision-table";
import type { DataTableRow } from "@/components/concept/data-table";

const rows = (table: string[][]): DataTableRow[] => table.map((cells) => ({ key: cells[0], cells }));

export const DOMAINS = rows([
  ["A server or process", "Survives", "Survives"],
  ["One Availability Zone (power, cooling, network in one data-centre group)", "Survives, if capacity is spread", "Survives"],
  ["A regional service impairment (a managed database, queue or DNS service in that region)", "Does not survive: every zone uses the same regional service", "Survives, if the other region has no dependency on it"],
  ["Users far from the region", "Every request crosses oceans", "Users are served from a nearby region"],
  ["A rule that some data must stay in one jurisdiction", "Only if the one region is in it", "Data can be pinned to the region its owner belongs to"],
]);

export const RTT_TABLE = rows([
  ["us-east", "—", "75 ms", "185 ms"],
  ["eu-west", "75 ms", "—", "115 ms"],
  ["ap-south", "185 ms", "115 ms", "—"],
]);

export const ROUTING = rows([
  ["Latency", "The region with the lowest measured latency for the user’s resolver; if it is unhealthy, the next best", "Speed. The answer for one user can change week to week as network paths change"],
  ["Geolocation", "The record for the user’s country or continent; if unhealthy, the next larger area, then the Default record", "Predictable placement: language, distribution rights, residency. Fallback goes only where you configured it"],
  ["Failover", "A primary record while its health check passes, otherwise a secondary", "Active-passive between two regions"],
  ["Weighted", "Records in the proportions you set", "Shifting a share of traffic, for example 10% to a new region"],
  ["Anycast (not DNS)", "One IP address announced from many locations; BGP delivers packets to a nearby one", "Moving traffic without waiting for DNS caches to expire, e.g. a global accelerator or CDN edge"],
]);

export const DECISIONS: DecisionRow[] = [
  {
    question: "Must the service keep working through the loss of a whole region?",
    answers: {
      "One region, multi-AZ": "No. A regional outage can be waited out or handled from backups.",
      "Active-passive regions": "Yes, after minutes of failover.",
      "Active-active regions": "Yes, with only the affected users moved.",
    },
    examples: {
      "One region, multi-AZ": "An internal HR portal can be down for a morning without serious harm.",
      "Active-passive regions": "A B2B invoicing system accepts a few minutes of downtime during a rare regional event.",
      "Active-active regions": "A global payment authoriser cannot stop approving card transactions because one region fails.",
    },
  },
  {
    question: "Where are the users, and how much latency can a request tolerate?",
    answers: {
      "One region, multi-AZ": "Users are mostly near one region.",
      "Active-passive regions": "Reads can be served locally from replicas; writes travel to one primary.",
      "Active-active regions": "Reads and writes must be near every user group.",
    },
    examples: {
      "One region, multi-AZ": "A regional bank’s mobile app has customers in one country.",
      "Active-passive regions": "A news site serves articles from local replicas but publishes from one newsroom region.",
      "Active-active regions": "A multiplayer game’s session service keeps players within ~50 ms of a server.",
    },
  },
  {
    question: "Can two regions accept writes to the same data?",
    answers: {
      "One region, multi-AZ": "Not applicable: one writer.",
      "Active-passive regions": "No. Exactly one writer, fenced during failover.",
      "Active-active regions": "Yes, with a conflict rule (LWW, CRDT) or by giving each record one home region.",
    },
    examples: {
      "One region, multi-AZ": "A ticket booking system relies on one database’s row locks.",
      "Active-passive regions": "A ledger must never apply two conflicting balances.",
      "Active-active regions": "Shopping-cart items merge cleanly; each user’s profile is written in their home region.",
    },
  },
  {
    question: "How much acknowledged data may be lost if a region disappears?",
    answers: {
      "One region, multi-AZ": "Bounded by zone-level replication and backups inside the region.",
      "Active-passive regions": "With async replication, the replication-lag window (seconds); with sync, none.",
      "Active-active regions": "Async: the lag window of the failed region’s writes; sync quorum: none, at a latency cost.",
    },
    examples: {
      "One region, multi-AZ": "An analytics dashboard can be rebuilt from raw events.",
      "Active-passive regions": "An order system accepts losing a second of orders and reconciles from payment records.",
      "Active-active regions": "A stock-trading order book uses synchronous quorum writes across three regions.",
    },
  },
  {
    question: "Must some data stay inside a jurisdiction?",
    answers: {
      "One region, multi-AZ": "Choose the region inside it.",
      "Active-passive regions": "Primary and standby both inside it.",
      "Active-active regions": "Pin each user’s data to a home region in their jurisdiction; route by geolocation.",
    },
    examples: {
      "One region, multi-AZ": "A German public-sector tool runs only in a Frankfurt region.",
      "Active-passive regions": "An EU health app pairs a Frankfurt primary with a Paris standby.",
      "Active-active regions": "A SaaS CRM serves EU tenants from EU regions and US tenants from US regions.",
    },
  },
  {
    question: "Can you afford to run and test full capacity in every region?",
    answers: {
      "One region, multi-AZ": "Lowest cost and operational load.",
      "Active-passive regions": "Pay for a standby you must still scale and rehearse.",
      "Active-active regions": "Pay for spare capacity everywhere plus conflict and routing logic.",
    },
    examples: {
      "One region, multi-AZ": "A startup’s first product runs in one region.",
      "Active-passive regions": "A mid-size retailer keeps a scaled-down standby and pre-reserves capacity for failover.",
      "Active-active regions": "A streaming service runs every region at less than full load so any one can absorb a neighbour.",
    },
  },
];

export const PITFALLS = [
  { mistake: "Hidden dependencies on the failed region", consequence: "The standby region still calls an auth service, secret store or config bucket that lives in the primary region, so it fails with it. Test failover with the primary region fully unreachable." },
  { mistake: "Treating async replication as zero data loss", consequence: "Writes acknowledged in the last lag window are not on the survivor. Monitor replication lag (e.g. AuroraGlobalDBRPOLag, DynamoDB ReplicationLatency) and alert on spikes." },
  { mistake: "Long DNS TTLs on failover records", consequence: "Resolvers keep sending users to the dead region until the TTL expires. Route 53 recommends 60 s or less on records with health checks; some clients cache longer anyway." },
  { mistake: "Promoting a new writer without fencing the old one", consequence: "If the old primary is only partitioned, both accept writes (split brain). Aurora calls its write fencing best-effort for this reason; make the storage layer reject the old writer." },
  { mistake: "Geolocation records without a healthy fallback", consequence: "When a location record and its Default both point at the failed region, Route 53 still answers with the unhealthy record and those users get nothing." },
  { mistake: "Assuming the survivor has room", consequence: "Other customers fail over too. Pre-provision or reserve capacity in the recovery region, or plan load shedding." },
  { mistake: "Never failing back", consequence: "After the outage the old region must be resynchronised (Aurora rebuilds it from the new primary) and traffic moved back deliberately, or you run without a standby." },
];

export const TAKEAWAYS = [
  "Multi-AZ survives a data-centre failure; only multiple regions survive a regional service failure, put users near servers worldwide and let data stay in a jurisdiction.",
  "Routing is DNS (latency, geolocation, failover) or anycast; DNS failover time ≈ check interval × failure threshold + TTL, plus promotion for a single writer.",
  "Async replication keeps writes fast but loses the lag window of acknowledged writes on a regional failure; sync replication loses nothing and adds an inter-region round trip to every write.",
  "Writing in several regions needs a conflict rule (last-writer-wins drops one write) or a home region per record.",
  "Residency rules decide placement: pin the data, route by geolocation, and keep a second in-jurisdiction region if those users must survive a regional failure.",
];

export const KOTLIN_HOME_REGION = `
enum class Region { US_EAST, EU_WEST, AP_SOUTH }

data class Account(val id: String, val home: Region, val euResident: Boolean)

// Your measured inter-region round-trip times.
fun rttMillis(from: Region, to: Region): Int = TODO()

// Where a write for this account may commit, given the regions that pass health checks.
fun writeRegionFor(account: Account, healthy: Set<Region>): Region? = when {
    // Residency: never fail over outside the EU; with one EU region, refuse instead.
    account.euResident -> Region.EU_WEST.takeIf { it in healthy }
    account.home in healthy -> account.home
    // Home region is down: promote the account to the nearest healthy region.
    else -> healthy.minByOrNull { rttMillis(account.home, it) }
}`;

export const HEALTH_CHECK_JSON = `{
  "Type": "HTTPS",
  "FullyQualifiedDomainName": "eu-west.api.example.com",
  "ResourcePath": "/health",
  "RequestInterval": 30,
  "FailureThreshold": 3
}`;

export const LATENCY_RECORD_JSON = `{
  "Changes": [{
    "Action": "UPSERT",
    "ResourceRecordSet": {
      "Name": "api.example.com",
      "Type": "A",
      "SetIdentifier": "eu-west-1",
      "Region": "eu-west-1",
      "TTL": 60,
      "ResourceRecords": [{ "Value": "203.0.113.10" }],
      "HealthCheckId": "11111111-2222-3333-4444-555555555555"
    }
  }]
}`;
