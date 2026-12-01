import { cn } from "@/lib/utils";

function Node({ name, value, tone }: { name: string; value: string; tone: "side" | "success" | "failure" }) {
  return (
    <div
      className={cn(
        "rounded-lg border px-2 py-1.5 text-center text-xs",
        tone === "side" && "border-flow-side/50 bg-flow-side/10",
        tone === "success" && "border-flow-success/40 bg-flow-success/10",
        tone === "failure" && "border-flow-failure/40 bg-flow-failure/10",
      )}
    >
      <p className="font-medium">{name}</p>
      <p className="font-mono text-muted-foreground">{value}</p>
    </div>
  );
}

function Cut() {
  return <div aria-hidden className="w-0 self-stretch border-l-2 border-dashed border-flow-failure" />;
}

/** The same partition against replication (copies diverge) and sharding alone (a slice becomes unreachable). */
export function ReplicationVsSharding() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <figure className="rounded-xl border p-3">
        <figcaption className="text-sm font-medium">Replication: one key, three copies</figcaption>
        <div className="mt-3 flex items-stretch gap-2">
          <div className="flex-1">
            <Node name="N1" value="k = v2" tone="side" />
          </div>
          <Cut />
          <div className="grid flex-[2] grid-cols-2 gap-2">
            <Node name="N2" value="k = v3" tone="side" />
            <Node name="N3" value="k = v3" tone="side" />
          </div>
        </div>
        <p className="mt-2 text-xs leading-5 text-flow-side">
          Both sides can serve and mutate the same key: answer possibly-stale, or refuse?
        </p>
      </figure>
      <figure className="rounded-xl border p-3">
        <figcaption className="text-sm font-medium">Sharding alone: each key has one home</figcaption>
        <div className="mt-3 flex items-stretch gap-2">
          <div className="grid flex-[2] grid-cols-2 gap-2">
            <Node name="S1" value="keys a–h" tone="success" />
            <Node name="S2" value="keys i–p" tone="success" />
          </div>
          <Cut />
          <div className="flex-1">
            <Node name="S3" value="keys q–z" tone="failure" />
          </div>
        </div>
        <p className="mt-2 text-xs leading-5 text-flow-failure">
          S3’s keys are simply unreachable; nothing can disagree. Partial unavailability, not inconsistency.
        </p>
      </figure>
    </div>
  );
}
