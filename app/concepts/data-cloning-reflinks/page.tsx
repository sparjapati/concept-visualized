import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { CloneSim } from "@/components/sims/reflink/clone-sim";
import { SeedingSim } from "@/components/sims/reflink/seeding-sim";
import { ReflinkProvider, ShowMeClone } from "@/components/sims/reflink/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { CloneAction } from "@/components/sims/reflink/store";
import {
  BINDER_ANALOGY,
  CLONE_CODE,
  FS_SUPPORT,
  FULL_COPY_COST,
  INODE_CODE,
  LINK_KINDS,
  MISTAKES,
  OPTIONS,
  PALLET_ANALOGY,
  REFCOUNT_RULES,
  ROWS,
  TAKEAWAYS,
} from "./content";

const SLUG = "data-cloning-reflinks";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ actions, children }: { actions: CloneAction; children: React.ReactNode }) {
  return <ShowMeClone action={actions}>{children}</ShowMeClone>;
}

export default function DataCloningPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ReflinkProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Copying is cheap; copying data is expensive.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            A reflink copy is the first without the second: a new file that points at the old file’s blocks until somebody writes.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <CloneSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="Every environment wants production-shaped data">
              <p>
                Devboxes (one per engineer), sandboxes (short-lived, per branch) and staging or UAT machines all need a realistic database, and
                “realistic” means production-sized. A full physical copy per environment fails on both axes:
              </p>
              <DataTable columns={["", "Full copy per environment", "Consequence"]} rows={FULL_COPY_COST} />
              <p>
                <strong>Data cloning</strong> turns the copy into bookkeeping. One masked copy of production is prepared centrally, and every
                environment gets a near-instant, near-free clone via the file system’s <strong>reflink</strong> support. It fits resets of a
                devbox, per-PR sandboxes, a staging refresh, destructive migration rehearsals, and reproducing a production data bug without
                touching production.
              </p>
              <Analogy items={BINDER_ANALOGY} />
            </Section>

            <Section id="reflink-and-cow" title="Reflink and copy-on-write">
              <p>
                A reflink creates a new file that shares the original’s disk blocks: no file data is read or written, only metadata. When a
                shared block is later written, the file system writes the new data to a fresh block and repoints <strong>only the file being
                written</strong>. The original never changes, and disk use grows only by the blocks that differ.
              </p>
              <p>Try it in the sim. Make a clone each way, then write to a devbox block, and watch which cells stay orange.</p>
              <div className="flex flex-wrap gap-2">
                <Show actions={{ type: "copy", mode: "reflink" }}>Show me: a reflink clone</Show>
                <Show actions={{ type: "copy", mode: "full" }}>Show me: a full copy</Show>
              </div>
              <p>
                In MySQL terms: inserting a row into <code>wallet</code> makes InnoDB modify one or a few 16 KB pages of{" "}
                <code>wallet.ibd</code> (four 4 KB XFS blocks each). Only those blocks are copied. The same write also touches the redo log,
                doublewrite buffer, undo tablespaces and binlog, and each gets new blocks the same way. XFS allocates CoW space in chunks (a CoW
                extent size hint, up to about 128 KB by default).
              </p>
            </Section>

            <Section id="refcounts" title="Shared blocks, not shared files">
              <p>
                A clone never points at a <em>file</em>. It points at <em>blocks</em>, and blocks are freed by a counter, not a filename. That’s
                why the snapshot is safe to delete. Reading a file goes through three hops, and a reflink copies only the middle one:
              </p>
              <CodeBlock language="text" code={INODE_CODE} />
              <p>
                The two inodes are now peers. No parent/child link is stored anywhere. XFS keeps the count in a per-allocation-group{" "}
                <strong>refcount btree</strong> (what <code>reflink=1</code> at <code>mkfs</code> enables):
              </p>
              <DataTable columns={["Event", "Effect on the refcount btree"]} rows={REFCOUNT_RULES} />
              <Analogy items={PALLET_ANALOGY} />
              <DataTable columns={["Mechanism", "What’s shared", "Delete the source?"]} rows={LINK_KINDS} />
              <p>A reflink is the useful middle: hard-link-cheap to create, with the independence of a real copy.</p>
              <div className="flex flex-wrap gap-2">
                <Show actions={{ type: "delete", file: "snapshot" }}>Show me: deleting the snapshot</Show>
              </div>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Deleting the snapshot doesn’t free space.</strong> With 20 devboxes, <code>rm -rf</code> drops each count from 21 to
                    20 and <code>df</code> barely moves.
                  </>,
                  <>
                    <strong>Refcounting protects the name, not the data.</strong> A clone survives the snapshot’s deletion; it does nothing
                    about losing the volume they both sit on.
                  </>,
                ]}
              />
            </Section>

            <Section id="fleet" title="Seeding a fleet">
              <p>
                One masked snapshot is built centrally; each environment clones it in seconds. The saving is everything nobody rewrites: raise
                the divergence up and watch the gap close.
              </p>
              <SeedingSim />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong><code>cp -a --reflink</code></strong> asks the kernel to clone each file with <code>ioctl(FICLONE)</code>.
                  </>,
                  <>
                    <strong>The kernel and XFS</strong> create the shared references, keep counts and perform CoW on write.
                  </>,
                  <>
                    <strong>MySQL, Mongo, Redis, Elasticsearch</strong> are unaware: they read and write ordinary files.
                  </>,
                ]}
              />
              <CodeBlock language="bash" code={CLONE_CODE} />
            </Section>

            <Section id="support" title="File system support">
              <DataTable columns={["File system", "Reflink", "Notes"]} rows={FS_SUPPORT} />
              <p>
                LVM thin snapshots, ZFS snapshots, Btrfs subvolume snapshots and cloud disk snapshots (AWS EBS) apply the same block-sharing
                principle to a <strong>whole volume</strong>. Same trade-off, coarser unit: handy for VM-based environments where per-file
                reflink isn’t available. Requirements for the per-file route: a reflink-capable file system and source and destination on the{" "}
                <strong>same</strong> one.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide how to seed a non-prod environment">
          <DecisionTable options={OPTIONS} rows={ROWS} />
          <p className="max-w-3xl">
            <strong>Synthetic data for tests that assert behaviour; cloned production-shaped data for tests that assert the system survives
            reality.</strong> Most teams need both.
          </p>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <BulletList spacing="relaxed" items={MISTAKES} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/blobs-and-large-objects/" className={link}>
                    Blobs and large objects
                  </Link>
                  : the same “share immutable blocks, write new ones” idea at object-store scale.
                </>,
                <>
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    Write-ahead log
                  </Link>
                  : why one InnoDB insert dirties the redo log, doublewrite and binlog blocks too.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ReflinkProvider>
    </ConceptPage>
  );
}
