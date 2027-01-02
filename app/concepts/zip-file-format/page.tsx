import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { CrcDemo } from "@/components/sims/zip/crc-demo";
import { DeflateSim } from "@/components/sims/zip/deflate-sim";
import { DEFLATE_PRESETS } from "@/components/sims/zip/presets";
import { DeflateProvider, ShowMeDeflate, ShowMeZip, ZipProvider, type ZipAction } from "@/components/sims/zip/store";
import { ZipSim } from "@/components/sims/zip/zip-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { describe, sampleVariant } from "@/lib/sim/zip";
import { conceptMetadata } from "@/lib/metadata";
import { BOX_ANALOGY, HUFFMAN_ANALOGY, LOCATE_CODE, LZ77_ANALOGY, METHODS, PITFALLS, STRUCTURE, TAKEAWAYS, ZIP_OPTIONS, ZIP_ROWS } from "./content";

const SLUG = "zip-file-format";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ patch, children }: { patch: Extract<ZipAction, { type: "set" }>["patch"]; children: React.ReactNode }) {
  return <ShowMeZip action={{ type: "set", patch }}>{children}</ShowMeZip>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

// Region ids for the "show me" buttons, taken from the same description the sim draws.
const ORIGINAL = describe(sampleVariant("original"));
const APPENDED = describe(sampleVariant("appended"));
const DELETED = describe(sampleVariant("deleted"));
const regionId = (regions: typeof ORIGINAL, kind: string, entry: number | null) => regions.find((r) => r.kind === kind && r.entry === entry)?.id ?? 0;

const preset = (id: string) => DEFLATE_PRESETS.find((p) => p.id === id)!.text;

export default function ZipFileFormatPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ZipProvider>
        <DeflateProvider>
          <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
            <p className="text-pretty">“Information is the resolution of uncertainty.”</p>
            <p className="mt-1 text-sm">Claude Shannon</p>
            <p className="mt-2 text-sm italic text-pretty">
              Compression works by removing everything that was never uncertain: repetition and predictability.
            </p>
          </blockquote>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
            <div className="lg:order-2">
              <StickySim>
                <ZipSim />
              </StickySim>
            </div>

            <div className="space-y-14 lg:order-1">
              <Section id="two-ideas" title="Two ideas in one file">
                <p>
                  A ZIP file bundles two separate ideas: a <strong>compression algorithm</strong> that shrinks each file’s data, and a{" "}
                  <strong>container format</strong> that packs multiple compressed files into one archive with a lookup table for finding
                  them again. The sim beside this text is a real archive of three files: click any coloured region to see what its bytes
                  mean. Standard tools open it.
                </p>
              </Section>

              <Section id="compression" title="Compression: DEFLATE (LZ77 + Huffman coding)">
                <p>
                  <strong>LZ77</strong> (duplicate elimination) scans the data for repeated sequences and replaces later occurrences with a
                  short <strong>(distance, length)</strong> pointer, “go back <em>distance</em> bytes, copy <em>length</em> bytes”, instead
                  of repeating the text. DEFLATE looks back at most 32 KiB (the <em>window</em>) and matches are 3 to 258 bytes long.
                </p>
                <Analogy items={LZ77_ANALOGY} />
                <DeflateSim />
                <Row>
                  <ShowMeDeflate action={{ type: "set", text: preset("repeats") }}>Show me: pure repetition</ShowMeDeflate>
                  <ShowMeDeflate action={{ type: "set", text: preset("unique") }}>Show me: nothing to match</ShowMeDeflate>
                  <ShowMeDeflate action={{ type: "set", text: "a".repeat(40) }}>Show me: one byte, 40 times</ShowMeDeflate>
                </Row>
                <p>
                  A match may even overlap itself, so “go back 1, copy 39” turns a single byte into forty: the decompressor copies from
                  its own output as it writes it.
                </p>
                <p>
                  <strong>Huffman coding</strong> (frequency-based recoding) then re-encodes the remaining literals and pointers so common
                  ones get short binary codes and rare ones get long ones.
                </p>
                <Analogy items={HUFFMAN_ANALOGY} />
                <p>
                  Together, LZ77 (finds repetition) and Huffman coding (exploits frequency) make up DEFLATE, the algorithm ZIP normally
                  uses to compress each file. ZIP records the method per file:
                </p>
                <DataTable columns={["Method", "What it is"]} rows={METHODS} />
                <p>
                  Data that is already compressed or random barely shrinks, because there is no repetition left to remove. That’s why the
                  archive in the sim stores <code>tiny.txt</code> instead: DEFLATE of two bytes would be longer than the two bytes.
                </p>
              </Section>

              <Section id="container" title="The container: many files, one archive">
                <p>
                  A ZIP archive isn’t compressed as one giant blob. Each file is compressed independently and stored as its own entry,
                  followed by a table of contents at the end:
                </p>
                <DataTable columns={["Record", "Signature", "What it holds"]} rows={STRUCTURE} />
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      The <strong>local file header</strong> carries the entry’s file name, compression method, compressed and uncompressed
                      size, and a <strong>CRC-32</strong>: a fingerprint used to verify the data wasn’t corrupted. (When an archive is
                      written as a stream, the sizes and CRC may instead follow the data in a <em>data descriptor</em>, and the central
                      directory is then the only reliable source.)
                    </>,
                    <>
                      The <strong>central directory</strong>, appended at the very end, lists every entry along with its byte offset in the
                      file.
                    </>,
                  ]}
                />
                <Row>
                  <Show patch={{ mode: "inspect", variant: "original", damage: "none", selected: regionId(ORIGINAL, "local-header", 0) }}>Show me: a local header</Show>
                  <Show patch={{ mode: "inspect", variant: "original", damage: "none", selected: regionId(ORIGINAL, "central-record", 0) }}>Show me: its directory record</Show>
                </Row>
                <p>
                  The directory record repeats the header’s fields and adds the <strong>local header offset</strong>; in the sim, use “go
                  there” next to that field to follow the pointer.
                </p>
              </Section>

              <Section id="from-the-end" title="Why readers start from the end">
                <p>
                  A ZIP reader jumps straight to the end of the file, finds the EOCD, reads the table of contents, then seeks directly to
                  just the file it wants, without decompressing everything else first. That’s why extracting a single file from a large
                  ZIP is nearly instant instead of requiring a full pass through the archive.
                </p>
                <CodeBlock language="kotlin" caption="Finding the EOCD" code={LOCATE_CODE} />
                <p>
                  The EOCD is 22 bytes plus a comment of up to 65,535, so the reader scans backwards and accepts a candidate only if its
                  own comment length lands exactly on the end of the file.
                </p>
                <Row>
                  <Show patch={{ mode: "list", variant: "original", damage: "none" }}>Show me: listing the files</Show>
                  <Show patch={{ mode: "extract", variant: "original", damage: "none", target: 2 }}>Show me: extracting the last file</Show>
                </Row>
                <p>
                  Listing reads only the tail and the directory, never a byte of file data. Extracting one file adds just that file’s
                  header and data.
                </p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>Damage the data:</strong> the file fails its CRC-32 (or its DEFLATE stream), and every other file still
                      extracts.
                    </>,
                    <>
                      <strong>Damage the last record:</strong> the reader never finds the EOCD, so the whole archive is unreadable even
                      though every file is intact.
                    </>,
                  ]}
                />
                <Row>
                  <Show patch={{ mode: "extract", variant: "original", damage: "data", target: 0 }}>Show me: one corrupt data byte</Show>
                  <Show patch={{ mode: "list", variant: "original", damage: "eocd" }}>Show me: a damaged last record</Show>
                  <Show patch={{ mode: "list", variant: "original", damage: "directory" }}>Show me: a damaged directory record</Show>
                </Row>
              </Section>

              <Section id="updating" title="Appending and deleting">
                <p>
                  Because the directory lives at the end, <strong>adding</strong> a file only overwrites the old central directory with
                  the new entry’s local header and data, then writes a fresh directory after it; nothing before it moves.{" "}
                  <strong>Deleting</strong> just drops the record from the directory: the bytes stay as dead space until the archive is
                  rewritten.
                </p>
                <Row>
                  <Show patch={{ mode: "inspect", variant: "appended", damage: "none", selected: regionId(APPENDED, "local-header", 3) }}>Show me: after adding a file</Show>
                  <Show patch={{ mode: "inspect", variant: "deleted", damage: "none", selected: regionId(DELETED, "dead", null) }}>Show me: after deleting one</Show>
                </Row>
                <Callout tone="side">
                  Readers trust the central directory, not the local headers. A file left in the dead space is invisible to them, which is
                  why “deleted” files can still be recovered from an archive, and why security tools scan for entries the directory
                  doesn’t mention.
                </Callout>
              </Section>

              <Section id="crc" title="CRC-32" collapsible>
                <p>
                  The CRC-32 is computed over the uncompressed bytes and stored in both the local header and the directory. An extractor
                  recomputes it after decompressing and compares. It detects accidental corruption very well and is not a security check:
                  it is easy to craft changes that keep it equal, and ZIP’s classic password encryption is weak, so use AES-based ZIP or
                  a different container when secrecy matters.
                </p>
                <CrcDemo />
              </Section>

              <Section id="analogy" title="The whole thing, as an analogy">
                <Analogy items={BOX_ANALOGY} />
              </Section>
            </div>
          </div>

          <Section id="how-to-decide" title="ZIP or .tar.gz?">
            <p className="max-w-3xl">
              Both bundle many files and compress them; they differ in <em>where</em> compression happens, which decides what is cheap.
            </p>
            <DecisionTable options={ZIP_OPTIONS} rows={ZIP_ROWS} />
            <div className="max-w-3xl">
              <Callout emphasis>
                Default to ZIP when people open single files or use Windows and macOS tools; to <code>.tar.gz</code> for whole-archive Unix
                distribution.
              </Callout>
            </div>
          </Section>

          <div className="max-w-3xl space-y-14">
            <Section id="mistakes" title="Common mistakes">
              <PitfallList items={PITFALLS} />
            </Section>

            <Section id="connections" title="Where this connects">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <Link href="/concepts/qr-codes/" className={link}>
                      QR codes
                    </Link>
                    : the opposite trade. A ZIP’s CRC-32 only <em>detects</em> corruption, while a QR code’s Reed-Solomon codewords also{" "}
                    <em>repair</em> it, at the cost of many extra bytes.
                  </>,
                  <>
                    <Link href="/concepts/write-ahead-log/" className={link}>
                      The write-ahead log
                    </Link>
                    : the same append-at-the-end idea, and checksums on every record.
                  </>,
                  <>
                    <Link href="/concepts/java-serialization/" className={link}>
                      Java serialization
                    </Link>
                    : another format that is really a byte layout, and the same lesson that bytes are only as trustworthy as their checks.
                  </>,
                ]}
              />
            </Section>

            <Section id="key-takeaways" title="Key takeaways">
              <Takeaways items={TAKEAWAYS} />
            </Section>
          </div>
        </DeflateProvider>
      </ZipProvider>
    </ConceptPage>
  );
}
