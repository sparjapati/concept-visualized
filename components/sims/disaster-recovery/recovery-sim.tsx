"use client";

import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import {
  DAY,
  DISCOVERY_DELAY,
  RESTORE_GB_PER_HOUR,
  STRATEGY_LABEL,
  backupTimes,
  clock,
  evaluate,
  formatDuration,
  initial,
  update,
  type Config,
  type Disaster,
  type Strategy,
} from "@/lib/sim/disaster-recovery";

const store = createSimStore("Recovery", update, () => initial);
export const RecoveryProvider = store.Provider;
export const ShowRecovery = store.ShowMe;

const STRATEGIES = [
  { value: "backup", label: "Backup" },
  { value: "pilot", label: "Pilot light" },
  { value: "warm", label: "Warm" },
  { value: "active", label: "Active/active" },
] as const satisfies readonly { value: Strategy; label: string }[];
const DISASTERS = [
  { value: "region", label: "Region lost" },
  { value: "corruption", label: "Data corrupted" },
] as const satisfies readonly { value: Disaster; label: string }[];

const numeric = (pairs: [number, string][]) => pairs.map(([v, label]) => ({ value: String(v), label }));
const BACKUP_EVERY = numeric([[5, "5 min (PITR)"], [60, "1 h"], [240, "4 h"], [1440, "24 h"]]);
const LAG = numeric([[1, "1 s"], [30, "30 s"], [300, "5 min"]]);
const SIZE = numeric([[100, "100 GB"], [500, "500 GB"], [2000, "2 TB"]]);
const TARGET_RPO = numeric([[1, "1 min"], [15, "15 min"], [60, "1 h"], [1440, "24 h"]]);
const TARGET_RTO = numeric([[15, "15 min"], [60, "1 h"], [240, "4 h"], [1440, "24 h"]]);
const STEP_KEYS = ["detect", "decide", "provision", "restore", "promote", "switch"];

function NumberPicker({ label, options, value, onChange }: {
  label: string; options: { value: string; label: string }[]; value: number; onChange: (v: number) => void;
}) {
  return <OptionPicker dropdown label={label} options={options} value={String(value)} onChange={v => onChange(Number(v))} />;
}

function Verdict({ ok }: { ok: boolean }) {
  return <span className={ok ? "text-flow-success" : "text-flow-failure"}>{ok ? "meets target" : "misses target"}</span>;
}

function Timeline({ s, r }: { s: Config; r: ReturnType<typeof evaluate> }) {
  const W = 360;
  const end = Math.max(DAY, Math.ceil(r.recoveredAt / 360) * 360);
  const x = (m: number) => (m / end) * W;
  const replicated = s.strategy !== "backup" && s.disaster === "region";
  const pitr = s.backupEvery <= 5;
  const hours = [];
  for (let h = 0; h * 60 <= end; h += end > DAY ? 12 : 6) hours.push(h * 60);
  return (
    <svg viewBox={`0 0 ${W} 74`} className="mt-3 w-full" role="img"
      aria-label={`Timeline: last recovery point ${clock(r.recoveryPoint)}, disaster ${clock(r.disasterAt)}, service back ${clock(r.recoveredAt)}`}>
      {/* Recoverable copies: snapshot ticks, a continuous log archive, or a live replica. */}
      {replicated ? (
        <rect x={0} y={14} width={x(r.recoveryPoint)} height={4} rx={2} fill="var(--flow-primary)" opacity={0.5} />
      ) : pitr ? (
        <rect x={0} y={14} width={x(r.disasterAt)} height={4} rx={2} fill="var(--flow-primary)" opacity={0.5} />
      ) : (
        backupTimes(s.backupEvery).map(t => (
          <rect key={t} x={x(t) - 1} y={8} width={2} height={14} fill="var(--flow-primary)" />
        ))
      )}
      <line x1={0} x2={W} y1={30} y2={30} stroke="var(--border)" strokeWidth={2} />
      {/* Data lost: from the recovery point to the disaster. */}
      <rect x={x(r.recoveryPoint)} y={24} width={Math.max(1.5, x(r.disasterAt) - x(r.recoveryPoint))} height={12} fill="var(--flow-failure)" opacity={0.75} />
      {/* Corrupt writes accepted until someone notices. */}
      {r.writesToReconcile > 0 && (
        <rect x={x(r.disasterAt)} y={24} width={x(r.outageStart) - x(r.disasterAt)} height={12} fill="var(--flow-failure)" opacity={0.3} />
      )}
      {/* Downtime: outage start to recovery. */}
      <rect x={x(r.outageStart)} y={24} width={Math.max(1.5, x(r.recoveredAt) - x(r.outageStart))} height={12} fill="var(--flow-side)" opacity={0.85} />
      <line x1={x(r.disasterAt)} x2={x(r.disasterAt)} y1={4} y2={42} stroke="var(--flow-failure)" strokeWidth={2} />
      <line x1={x(r.recoveredAt)} x2={x(r.recoveredAt)} y1={4} y2={42} stroke="var(--flow-success)" strokeWidth={2} />
      {hours.map(m => (
        <text key={m} x={Math.min(W - 14, Math.max(14, x(m)))} y={56} textAnchor="middle" className="fill-muted-foreground" fontSize={9}>
          {clock(m).replace(" +1d", "")}
        </text>
      ))}
      <text x={Math.min(W - 40, Math.max(40, x(r.disasterAt)))} y={70} textAnchor="middle" fontSize={9} className="fill-flow-failure">
        {s.disaster === "region" ? "region lost" : "corrupted"} {clock(r.disasterAt)}
      </text>
    </svg>
  );
}

export function RecoverySim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const r = evaluate(s);
  const usesRestore = s.strategy === "backup" || s.disaster === "corruption";
  const maxStep = Math.max(...r.steps.map(step => step.minutes));

  return (
    <SimFrame label="Disaster recovery lab" ref={simRef} meta={`standby ≈ ${r.standbyCost}% of prod`}
      controls={<>
        <OptionPicker label="Strategy" value={s.strategy} options={STRATEGIES} onChange={strategy => dispatch({ strategy })} />
        <OptionPicker label="Disaster" value={s.disaster} options={DISASTERS} onChange={disaster => dispatch({ disaster })} />
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          <NumberPicker label="Backup every" options={BACKUP_EVERY} value={s.backupEvery} onChange={backupEvery => dispatch({ backupEvery })} />
          {s.strategy !== "backup" && (
            <NumberPicker label="Replication lag" options={LAG} value={s.lagSeconds} onChange={lagSeconds => dispatch({ lagSeconds })} />
          )}
          {usesRestore && (
            <NumberPicker label="Data to restore" options={SIZE} value={s.sizeGb} onChange={sizeGb => dispatch({ sizeGb })} />
          )}
          <NumberPicker label="Target RPO" options={TARGET_RPO} value={s.targetRpo} onChange={targetRpo => dispatch({ targetRpo })} />
          <NumberPicker label="Target RTO" options={TARGET_RTO} value={s.targetRto} onChange={targetRto => dispatch({ targetRto })} />
        </div>
        <label className="block text-xs font-medium">
          Disaster at <span className="float-right font-mono">{clock(s.disasterAt)}</span>
          <input type="range" min={0} max={DAY - 15} step={15} value={s.disasterAt}
            className="mt-1 block w-full accent-flow-primary" onChange={e => dispatch({ disasterAt: Number(e.target.value) })} />
        </label>
        <Button size="sm" variant="outline" onClick={() => dispatch({ preset: "nightly" })}>Reset</Button>
      </>}
      footnote={<>
        Illustrative numbers, not provider defaults. Backups run from 00:00 and are copied off-site at once.
        Restore runs at {RESTORE_GB_PER_HOUR} GB/h; corruption is noticed {DISCOVERY_DELAY} min later.
      </>}>
      <Timeline s={s} r={r} />
      <Legend className="mt-1" items={[
        { label: "recovery points", colour: "var(--flow-primary)", shape: "square" },
        { label: "data lost", colour: "var(--flow-failure)", shape: "square" },
        { label: "downtime", colour: "var(--flow-side)", shape: "square" },
        { label: "back online", colour: "var(--flow-success)", shape: "square" },
      ]} />
      <div aria-live="polite" className="mt-2 space-y-2 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-muted p-2">
            <p className="text-xs text-muted-foreground">Data lost (achieved RPO)</p>
            <p className="font-mono font-semibold">{r.dataLost ? formatDuration(r.dataLost) : "none"}</p>
            <p className="text-xs"><Verdict ok={r.meetsRpo} /> of {formatDuration(s.targetRpo)}</p>
          </div>
          <div className="rounded-lg bg-muted p-2">
            <p className="text-xs text-muted-foreground">Downtime (achieved RTO)</p>
            <p className="font-mono font-semibold">{formatDuration(r.downtime)}</p>
            <p className="text-xs"><Verdict ok={r.meetsRto} /> of {formatDuration(s.targetRto)}</p>
          </div>
        </div>
        <ol className="space-y-0.5 text-xs">
          {r.steps.map(step => (
            <li key={step.key}>
              <div className="flex justify-between gap-2">
                <span>{step.label}</span>
                <span className="font-mono">{formatDuration(step.minutes)}</span>
              </div>
              <div className="h-1 rounded-full bg-muted">
                <div className="h-1 rounded-full" style={{ width: (step.minutes / maxStep) * 100 + "%", backgroundColor: entityColourOf(STEP_KEYS, step.key) }} />
              </div>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">
          {r.replicaCorrupted
            ? `The ${STRATEGY_LABEL[s.strategy].toLowerCase()} replica copied the bad writes, so recovery comes from backup. `
            : ""}
          {r.writesToReconcile
            ? `Restored to ${clock(r.recoveryPoint)}; ${r.writesToReconcile} min of writes made after the corruption must be checked and replayed.`
            : `Recovered to ${clock(r.recoveryPoint)}, back online at ${clock(r.recoveredAt)}.`}
        </p>
      </div>
    </SimFrame>
  );
}
