"use client";

import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { cn } from "@/lib/utils";
import {
  NOW_MS, PAGE_SIZE, account, feedRun, initialFeed, reduceFeed, type FeedAction, type FeedState, type ModeRun, type Order,
  type Paging, type ServedItem,
} from "@/lib/sim/photo-sharing";

const store = createSimStore<FeedState, FeedAction>("Feed", reduceFeed, () => initialFeed);
export const FeedProvider = store.Provider;
export const ShowFeed = store.ShowMe;

const THRESHOLDS = [
  { value: "inf", label: "None", n: Infinity },
  { value: "10m", label: "10M+", n: 10_000_000 },
  { value: "1m", label: "1M+", n: 1_000_000 },
  { value: "100k", label: "100k+", n: 100_000 },
  { value: "0", label: "All", n: 0 },
] as const;
type ThresholdKey = (typeof THRESHOLDS)[number]["value"];
const thresholdKey = (n: number): ThresholdKey => THRESHOLDS.find((t) => t.n === n)?.value ?? "1m";

const ORDERS: readonly { value: Order; label: string }[] = [
  { value: "ranked", label: "Ranked" },
  { value: "chrono", label: "Chronological" },
];
const PAGINGS: readonly { value: Paging; label: string }[] = [
  { value: "cursor", label: "Keyset cursor" },
  { value: "offset", label: "Offset" },
];

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
function age(ms: number) {
  const min = Math.round((NOW_MS - ms) / 60_000);
  if (min <= 0) return "just now";
  return min < 60 ? `${min}m` : `${Math.round(min / 60)}h`;
}

function Row({ i, order }: { i: ServedItem; order: Order }) {
  const a = account(i.post.authorId);
  return (
    <li className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border px-2 py-1 text-xs",
      i.duplicate && "border-flow-failure bg-flow-failure/10")}>
      <span className="min-w-0 font-medium">@{a.handle}</span>
      {i.post.arrived && <span className="rounded bg-flow-success/15 px-1 text-flow-success">new</span>}
      <span className="text-muted-foreground">{age(i.post.createdMs)}</span>
      {order === "ranked" && <span className="font-mono text-muted-foreground tabular-nums">score {i.score.toFixed(2)}</span>}
      <span className="ml-auto flex items-center gap-1.5">
        {i.duplicate && <span className="font-medium text-flow-failure">duplicate</span>}
        <span className={cn("rounded px-1", i.source === "pull" ? "bg-flow-side/15 text-flow-side" : "bg-flow-primary/15 text-flow-primary")}>
          {i.source}
        </span>
      </span>
    </li>
  );
}

function caption(s: FeedState, offset: ModeRun, cursor: ModeRun): { text: string; tone: string } {
  const last = s.events[s.events.length - 1];
  const prev = s.events.slice(0, -1).includes("newPost") || s.events.slice(0, -1).includes("deleteSeen");
  if (last === "newPost") return { text: "A post arrived. Load the next page to see what each pagination does.", tone: "text-flow-success" };
  if (last === "deleteSeen") return { text: "A post you already saw was deleted. Load the next page.", tone: "text-flow-side" };
  if (!prev) return { text: `Page ${cursor.pages.length} of the feed. Add a new post or delete one, then page on.`, tone: "text-muted-foreground" };
  const o = `Offset: ${offset.duplicates} duplicate, ${offset.skips} skipped.`;
  const c = `Cursor: ${cursor.duplicates} duplicate, ${cursor.skips} skipped.`;
  const bad = offset.duplicates + offset.skips > 0;
  return { text: `${o} ${c}`, tone: bad ? "text-flow-failure" : "text-flow-success" };
}

export function FeedSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const r = feedRun(s);
  const shown = r[s.paging];
  const pages = shown.pages.slice(-2);
  const firstShown = shown.pages.length - pages.length + 1;
  const cap = caption(s, r.offset, r.cursor);
  const servedCount = r.cursor.pages.flat().length;
  return (
    <SimFrame label="Home feed read path" ref={simRef}
      meta={`${PAGE_SIZE} per page · ${r.total} posts`}
      controls={<>
        <div className="flex flex-wrap gap-x-4 gap-y-3">
          <OptionPicker label="Order" value={s.order} options={ORDERS}
            onChange={(order) => dispatch({ type: "settings", patch: { order } })} />
          <OptionPicker label="Pagination" value={s.paging} options={PAGINGS}
            onChange={(paging) => dispatch({ type: "settings", patch: { paging } })} />
        </div>
        <OptionPicker label="Accounts pulled at read time (by followers)" value={thresholdKey(s.threshold)} options={THRESHOLDS}
          onChange={(v) => dispatch({ type: "settings", patch: { threshold: THRESHOLDS.find((t) => t.value === v)!.n } })} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={r.offset.exhausted && r.cursor.exhausted} onClick={() => dispatch({ type: "page" })}>
            Next page
          </Button>
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "newPost" })}>New post arrives</Button>
          <Button size="sm" variant="outline" disabled={servedCount === 0} onClick={() => dispatch({ type: "deleteSeen" })}>
            Delete a seen post
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "reset" })}>Reset</Button>
        </div>
      </>}
      footnote={<>
        Illustrative score: affinity × log10(10 + likes per 1k followers) × 0.5^(age ÷ 6 h), at a frozen “now”; accounts and
        numbers are made up. <span className="text-flow-primary">push</span> = precomputed feed list,{" "}
        <span className="text-flow-side">pull</span> = celebrity timeline read at request time.
      </>}>
      <div className="mt-3 space-y-3 text-sm">
        <p className="rounded-md bg-muted px-2 py-1 font-mono text-xs break-all">GET /v1/feed?{shown.next}</p>

        <div className="space-y-2">
          {pages.map((p, k) => (
            <div key={firstShown + k}>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Page {firstShown + k}</p>
              <ol className="space-y-1">{p.map((i) => <Row key={i.post.id} i={i} order={s.order} />)}</ol>
            </div>
          ))}
          {shown.exhausted && <p className="text-xs text-muted-foreground">End of feed.</p>}
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg border p-2 text-xs">
          <div><dt className="text-muted-foreground">Lists merged per read</dt>
            <dd className="font-mono">{r.cost.listsMerged} ({r.cost.pushedAccounts ? "1 feed list + " : ""}{r.cost.pulledAccounts} pulled)</dd></div>
          <div><dt className="text-muted-foreground">Fan-out writes for these posts</dt>
            <dd className="font-mono">{fmt(r.cost.fanOutWrites)}</dd></div>
          <div><dt className="text-muted-foreground">New above (needs refresh)</dt>
            <dd className="font-mono">{shown.newAbove}</dd></div>
          <div><dt className="text-muted-foreground">Duplicate / skipped</dt>
            <dd className="font-mono">
              <span className={cn(r.offset.duplicates + r.offset.skips > 0 && "text-flow-failure")}>offset {r.offset.duplicates}/{r.offset.skips}</span>
              {" · "}
              <span className={cn(r.cursor.duplicates + r.cursor.skips > 0 && "text-flow-failure")}>cursor {r.cursor.duplicates}/{r.cursor.skips}</span>
            </dd></div>
        </dl>

        <p aria-live="polite" className={cn("min-h-8 text-xs", cap.tone)}>{cap.text}</p>
      </div>
    </SimFrame>
  );
}
