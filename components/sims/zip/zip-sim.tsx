"use client";

import { useMemo } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  METHOD_NAME,
  describe,
  findEocd,
  hex,
  inflate,
  readZip,
  regionIndex,
  sampleVariant,
  type Region,
  type RegionKind,
} from "@/lib/sim/zip";
import { cn } from "@/lib/utils";
import { useZip, type ZipDamage, type ZipMode, type ZipVariant } from "./store";

const KIND_COLOUR: Record<RegionKind, string> = {
  "local-header": "var(--flow-primary)",
  name: entityColour(2),
  data: "var(--flow-success)",
  "central-record": "var(--flow-side)",
  eocd: entityColour(4),
  dead: "var(--muted-foreground)",
};
const KIND_LABEL: Record<RegionKind, string> = {
  "local-header": "Local file header",
  name: "File name",
  data: "File data",
  "central-record": "Central directory record",
  eocd: "End of central directory",
  dead: "Unreferenced",
};

const MODES: { value: ZipMode; label: string }[] = [
  { value: "inspect", label: "Inspect bytes" },
  { value: "list", label: "List the files" },
  { value: "extract", label: "Extract one file" },
];
const VARIANTS: { value: ZipVariant; label: string }[] = [
  { value: "original", label: "Original" },
  { value: "appended", label: "After adding a file" },
  { value: "deleted", label: "After deleting one" },
];
const DAMAGES: { value: ZipDamage; label: string }[] = [
  { value: "none", label: "None" },
  { value: "data", label: "A data byte" },
  { value: "directory", label: "A directory record" },
  { value: "eocd", label: "The last record" },
];

/** Which byte to flip for each kind of damage, in the undamaged archive. */
function damageIndex(regions: Region[], damage: ZipDamage): number | null {
  if (damage === "none") return null;
  const kind: RegionKind = damage === "data" ? "data" : damage === "directory" ? "central-record" : "eocd";
  const region = regions.find((r) => r.kind === kind && (kind !== "data" || r.end - r.start > 3));
  if (!region) return null;
  return damage === "data" ? region.start + 2 : region.start;
}

function describeRegion(region: Region, bytes: Uint8Array): string | null {
  return region.kind === "name" ? `"${new TextDecoder().decode(bytes.slice(region.start, region.end))}", as UTF-8` : null;
}

/** A real ZIP, byte by byte: click a region to see its fields, then let a reader open it from the end, extract one file, or choke on damage. */
export function ZipSim() {
  const { state, dispatch, simRef } = useZip();
  const model = useMemo(() => {
    const clean = sampleVariant(state.variant);
    const regions = describe(clean);
    const map = regionIndex(regions, clean.length);
    const flipAt = damageIndex(regions, state.damage);
    const bytes = Uint8Array.from(clean);
    if (flipAt !== null) bytes[flipAt] ^= 0x55;
    return { clean, regions, map, bytes, flipAt };
  }, [state.variant, state.damage]);

  const { regions, bytes, map, flipAt } = model;
  const entryNames = useMemo(() => {
    const r = readZip(model.clean);
    return r.ok ? r.entries.map((e) => e.name) : [];
  }, [model.clean]);

  const read = useMemo(() => (state.mode === "inspect" ? null : readZip(bytes, state.mode === "extract" ? Math.min(state.target, entryNames.length - 1) : undefined)), [bytes, state.mode, state.target, entryNames.length]);
  const touched = useMemo(() => {
    if (!read) return null;
    const set = new Uint8Array(bytes.length);
    for (const s of read.steps) set.fill(1, s.start, s.end);
    return set;
  }, [read, bytes.length]);

  const selected = regions.find((r) => r.id === state.selected) ?? null;
  const selectedByte = (i: number) => (selected ? map[i] === selected.id : false);
  const eocd = findEocd(model.clean);

  return (
    <SimFrame
      ref={simRef}
      label="A ZIP, byte by byte"
      meta={`${bytes.length} bytes · ${entryNames.length} files`}
      controls={
        <>
          <OptionPicker label="Archive" options={VARIANTS} value={state.variant} onChange={(variant) => dispatch({ type: "set", patch: { variant } })} />
          <OptionPicker label="The reader" options={MODES} value={state.mode} onChange={(mode) => dispatch({ type: "set", patch: { mode } })} />
          {state.mode === "extract" && (
            <OptionPicker
              label="Extract"
              options={entryNames.map((n, i) => ({ value: String(i), label: n }))}
              value={String(Math.min(state.target, Math.max(entryNames.length - 1, 0)))}
              onChange={(v) => dispatch({ type: "set", patch: { target: Number(v) } })}
            />
          )}
          <OptionPicker label="Corrupt" options={DAMAGES} value={state.damage} onChange={(damage) => dispatch({ type: "set", patch: { damage } })} />
        </>
      }
      footnote="Every byte here is real: the archive is valid, and standard unzip tools read it. Corruption flips one byte (red outline)."
    >
      <div
        role="group"
        aria-label={`The ${bytes.length} bytes of the archive, coloured by region`}
        className="mt-3 flex flex-wrap gap-px"
        onClick={(e) => {
          const i = (e.target as HTMLElement).dataset.i;
          if (i !== undefined && map[Number(i)] >= 0) dispatch({ type: "set", patch: { selected: map[Number(i)], mode: "inspect" } });
        }}
      >
        {Array.from(bytes, (b, i) => {
          const region = regions[map[i]];
          const dim = touched ? touched[i] === 0 : selected !== null && !selectedByte(i);
          return (
            <span
              key={i}
              data-i={i}
              title={`byte ${i}: 0x${hex(b)}${region ? `, ${region.label}` : ""}`}
              className={cn(
                "size-[9px] cursor-pointer rounded-[1px] transition-opacity motion-reduce:transition-none",
                dim ? "opacity-25" : "opacity-100",
                i === flipAt && "outline-2 outline-flow-failure",
              )}
              style={{ backgroundColor: region ? KIND_COLOUR[region.kind] : "var(--muted-foreground)" }}
            />
          );
        })}
      </div>
      <Legend
        className="mt-2"
        items={(["local-header", "name", "data", "central-record", "eocd"] as RegionKind[]).map((k) => ({ label: KIND_LABEL[k], colour: KIND_COLOUR[k], shape: "square" as const }))}
      />

      <div className="mt-3 space-y-1" aria-live="polite">
        {state.mode === "inspect" ? (
          <>
            <label className="block text-xs font-medium" htmlFor="zip-region">
              Region (or click bytes)
            </label>
            <select
              id="zip-region"
              value={state.selected}
              onChange={(e) => dispatch({ type: "set", patch: { selected: Number(e.target.value) } })}
              className="w-full rounded-md border bg-background px-2 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} (bytes {r.start}-{r.end - 1})
                </option>
              ))}
            </select>
            {selected && <RegionPanel region={selected} bytes={bytes} regions={regions} onGo={(id) => dispatch({ type: "set", patch: { selected: id } })} />}
          </>
        ) : read ? (
          <ReadPanel read={read} total={bytes.length} eocdOffset={eocd?.offset ?? null} />
        ) : null}
      </div>
    </SimFrame>
  );
}

function RegionPanel({ region, bytes, regions, onGo }: { region: Region; bytes: Uint8Array; regions: Region[]; onGo: (id: number) => void }) {
  const raw = bytes.slice(region.start, region.end);
  const note = describeRegion(region, bytes);
  let decoded: string | null = null;
  if (region.kind === "data") {
    const local = regions.find((r) => r.kind === "local-header" && r.entry === region.entry);
    const method = local ? local.fields.find((f) => f.name === "method")!.raw : 0;
    try {
      decoded = `${METHOD_NAME[method] ?? "unknown method"}: ${raw.length} bytes on disk → “${new TextDecoder().decode(Uint8Array.from(method === 0 ? Array.from(raw) : inflate(Array.from(raw)))).replace(/\n/g, "⏎")}”`;
    } catch {
      decoded = "can't be decompressed";
    }
  }
  return (
    <div className="rounded-lg border bg-muted/30 p-2">
      <p className="text-xs font-medium">
        {region.label} <span className="font-normal text-muted-foreground">· {raw.length} bytes from {region.start}</span>
      </p>
      {region.fields.length > 0 ? (
        <div className="mt-1 max-h-44 overflow-auto">
          <table className="w-full text-[11px] leading-4">
            <thead className="sr-only">
              <tr>
                <th>Field</th>
                <th>Bytes</th>
                <th>Meaning</th>
              </tr>
            </thead>
            <tbody>
              {region.fields.map((f) => {
                const target = f.name === "local header offset" ? regions.find((r) => r.kind === "local-header" && r.start === f.raw) : null;
                return (
                  <tr key={f.name} className="align-top">
                    <th scope="row" className="pr-2 text-left font-normal whitespace-nowrap text-muted-foreground">
                      {f.name}
                    </th>
                    <td className="pr-2 font-mono whitespace-nowrap">
                      {Array.from(bytes.slice(f.offset, f.offset + f.size), (b) => hex(b)).join(" ")}
                    </td>
                    <td>
                      {f.meaning}
                      {target && (
                        <>
                          {" "}
                          <button type="button" className="underline underline-offset-2 hover:text-flow-primary" onClick={() => onGo(target.id)}>
                            go there
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-1 font-mono text-[11px] break-all text-muted-foreground">
          {Array.from(raw.slice(0, 48), (b) => hex(b)).join(" ")}
          {raw.length > 48 ? " …" : ""}
        </p>
      )}
      {note && <p className="mt-1 text-xs">{note}</p>}
      {decoded && <p className="mt-1 text-xs">{decoded}</p>}
      {region.kind === "dead" && <p className="mt-1 text-xs">No directory record points here: a deleted file’s bytes, still taking space.</p>}
    </div>
  );
}

function ReadPanel({ read, total, eocdOffset }: { read: ReturnType<typeof readZip>; total: number; eocdOffset: number | null }) {
  const pct = Math.round((read.touched / total) * 100);
  const failed = !read.ok;
  const extracted = read.ok ? read.extracted : undefined;
  const problem = !read.ok ? read.error : read.ok && read.error ? read.error : extracted && !extracted.crcOk ? `CRC-32 mismatch: the directory says 0x${extracted.crcStored.toString(16).toUpperCase().padStart(8, "0")}, the data hashes to 0x${extracted.crcActual.toString(16).toUpperCase().padStart(8, "0")}` : null;
  return (
    <div className={cn("rounded-lg border px-2.5 py-2", problem ? "border-flow-failure/50 bg-flow-failure/10" : "border-flow-success/50 bg-flow-success/10")}>
      <ol className="space-y-0.5 text-xs">
        {read.steps.map((s, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>
              {i + 1}. {s.label}
            </span>
            <span className="font-mono text-muted-foreground tabular-nums">
              {s.end - s.start} B @ {s.start}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-1.5 text-sm">
        Read <strong>{read.touched}</strong> of {total} bytes ({pct}%){!failed && eocdOffset !== null ? ", starting from the last 22" : ""}.
      </p>
      {problem ? (
        <p className="mt-1 text-sm font-medium">{problem}</p>
      ) : extracted ? (
        <p className="mt-1 text-sm font-medium">
          {extracted.name}: CRC-32 OK → “{extracted.text.replace(/\n/g, "⏎")}”
        </p>
      ) : read.ok ? (
        <p className="mt-1 text-sm font-medium">{read.entries.length} files: {read.entries.map((e) => e.name).join(", ")}</p>
      ) : null}
    </div>
  );
}
