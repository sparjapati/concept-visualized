/**
 * Disaster recovery lab: pick a strategy, a backup interval and a replication lag, then lose the
 * whole region (or corrupt the data) at a time of day. Everything is in minutes on one day
 * (0 = 00:00, 1440 = next midnight). All durations are illustrative, chosen so each strategy
 * lands inside the RPO/RTO range AWS gives for it (Well-Architected REL13-BP02).
 */
export type Strategy = "backup" | "pilot" | "warm" | "active";
export type Disaster = "region" | "corruption";

export type Config = {
  strategy: Strategy;
  disaster: Disaster;
  /** Minutes between recoverable backup points; 5 models continuous log archiving (PITR). */
  backupEvery: number;
  /** Asynchronous replication lag to the recovery site, in seconds (pilot, warm, active). */
  lagSeconds: number;
  sizeGb: number;
  /** Minute of the day the disaster strikes. */
  disasterAt: number;
  targetRpo: number;
  targetRto: number;
};

export const initial: Config = {
  strategy: "backup",
  disaster: "region",
  backupEvery: 1440,
  lagSeconds: 30,
  sizeGb: 500,
  disasterAt: 23 * 60,
  targetRpo: 60,
  targetRto: 4 * 60,
};

export const DAY = 24 * 60;
/** Illustrative restore throughput from backup storage into a fresh database. */
export const RESTORE_GB_PER_HOUR = 500;
/** Illustrative delay before someone notices corrupted data. */
export const DISCOVERY_DELAY = 60;
const CORRUPTION_DECIDE = 15;
const REPOINT = 5;

type StepTimes = { detect: number; decide: number; provision: number; promote: number; switch: number };
/** Illustrative minutes per recovery step for a region loss. Restore time is computed from size. */
export const STEPS: Record<Strategy, StepTimes> = {
  backup: { detect: 5, decide: 15, provision: 60, promote: 0, switch: 5 },
  pilot: { detect: 5, decide: 15, provision: 15, promote: 5, switch: 5 },
  warm: { detect: 5, decide: 5, provision: 5, promote: 3, switch: 5 },
  active: { detect: 1, decide: 0, provision: 0, promote: 0, switch: 1 },
};
/** Illustrative always-on cost of the recovery site, as % of the production site. */
export const STANDBY_COST: Record<Strategy, number> = { backup: 5, pilot: 15, warm: 40, active: 100 };

export const STRATEGY_LABEL: Record<Strategy, string> = {
  backup: "Backup & restore",
  pilot: "Pilot light",
  warm: "Warm standby",
  active: "Active/active",
};

const PROVISION_LABEL: Record<Strategy, string> = {
  backup: "Deploy infrastructure from code",
  pilot: "Start and scale app servers",
  warm: "Scale up the standby fleet",
  active: "Nothing to provision",
};

const scenarios = {
  nightly: { strategy: "backup", backupEvery: 1440, disasterAt: 23 * 60 },
  pitr: { strategy: "backup", backupEvery: 5, disasterAt: 23 * 60 + 2 },
  pilot: { strategy: "pilot" },
  warm: { strategy: "warm" },
  active: { strategy: "active", lagSeconds: 1 },
  "corrupt-active": { strategy: "active", disaster: "corruption", backupEvery: 1440 },
  "corrupt-pitr": { strategy: "warm", disaster: "corruption", backupEvery: 5 },
} as const satisfies Record<string, Partial<Config>>;
export type Scenario = keyof typeof scenarios;

export function preset(name: Scenario): Config {
  return { ...initial, ...scenarios[name] };
}

export type Action = Partial<Config> | { preset: Scenario };
export function update(s: Config, action: Action): Config {
  return "preset" in action ? preset(action.preset) : { ...s, ...action };
}

/** The newest backup point at or before minute `t`, with backups every `every` minutes from 00:00. */
export function recoveryPoint(t: number, every: number) {
  return Math.floor(t / every) * every;
}

export function backupTimes(every: number) {
  const times: number[] = [];
  for (let t = 0; t < DAY; t += every) times.push(t);
  return times;
}

export type Step = { key: keyof StepTimes | "restore"; label: string; minutes: number };

export function evaluate(s: Config) {
  const restoreMinutes = (s.sizeGb / RESTORE_GB_PER_HOUR) * 60;
  const replicated = s.strategy !== "backup";
  const corruption = s.disaster === "corruption";
  const pitr = s.backupEvery <= 5;

  let point: number;
  let steps: Step[];
  if (corruption) {
    // Replication faithfully copies the bad writes, so the replica is no recovery point.
    // Continuous log archiving can stop replay just before the bad write; snapshots cannot.
    point = pitr ? s.disasterAt : recoveryPoint(s.disasterAt, s.backupEvery);
    steps = [
      { key: "decide", label: "Find the last clean point", minutes: CORRUPTION_DECIDE },
      { key: "restore", label: `Restore ${s.sizeGb} GB from backup`, minutes: restoreMinutes },
      { key: "switch", label: "Point the app at the restored copy", minutes: REPOINT },
    ];
  } else {
    point = replicated ? s.disasterAt - s.lagSeconds / 60 : recoveryPoint(s.disasterAt, s.backupEvery);
    const t = STEPS[s.strategy];
    steps = [
      { key: "detect", label: s.strategy === "active" ? "Health checks fail" : "Detect the outage", minutes: t.detect },
      { key: "decide", label: "Decide to fail over", minutes: t.decide },
      { key: "provision", label: PROVISION_LABEL[s.strategy], minutes: t.provision },
      { key: "restore", label: `Restore ${s.sizeGb} GB from backup`, minutes: replicated ? 0 : restoreMinutes },
      { key: "promote", label: "Promote the replica to primary", minutes: t.promote },
      { key: "switch", label: s.strategy === "active" ? "Route traffic away" : "Switch DNS / traffic", minutes: t.switch },
    ];
  }
  steps = steps.filter(step => step.minutes > 0);

  const downtime = steps.reduce((sum, step) => sum + step.minutes, 0);
  const dataLost = s.disasterAt - point;
  const outageStart = s.disasterAt + (corruption ? DISCOVERY_DELAY : 0);
  return {
    disasterAt: s.disasterAt,
    recoveryPoint: point,
    dataLost,
    steps,
    downtime,
    outageStart,
    recoveredAt: outageStart + downtime,
    meetsRpo: dataLost <= s.targetRpo,
    meetsRto: downtime <= s.targetRto,
    standbyCost: STANDBY_COST[s.strategy],
    replicaCorrupted: corruption && replicated,
    /** Writes accepted between the corruption and its discovery that the restore rolls back. */
    writesToReconcile: corruption ? DISCOVERY_DELAY : 0,
  };
}

/** "2 h 25 min", "45 min", "30 s". */
export function formatDuration(minutes: number) {
  if (minutes < 1) return `${Math.round(minutes * 60)} s`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Minute of the day (may run past midnight) as "23:00" or "01:25 +1d". */
export function clock(minute: number) {
  const total = Math.round(minute);
  const day = Math.floor(total / DAY);
  const m = total - day * DAY;
  const hh = String(Math.floor(m / 60)).padStart(2, "0");
  const mm = String(m % 60).padStart(2, "0");
  return `${hh}:${mm}${day ? " +1d" : ""}`;
}
