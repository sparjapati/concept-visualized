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
import { CodewordsView } from "@/components/sims/qr/codewords-view";
import { MaskSim } from "@/components/sims/qr/mask-sim";
import { QrSim } from "@/components/sims/qr/qr-sim";
import { QrProvider, ShowMeQr, type QrAction } from "@/components/sims/qr/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { ANATOMY, LEVEL_OPTIONS, LEVEL_ROWS, LEVEL_TABLE, MASK_CODE, MORSE_ANALOGY, PITFALLS, RS_CODE, TAKEAWAYS, WHOLE_ANALOGY } from "./content";

const SLUG = "qr-codes";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ action, children }: { action: QrAction; children: React.ReactNode }) {
  return <ShowMeQr action={action}>{children}</ShowMeQr>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function QrCodesPage() {
  return (
    <ConceptPage slug={SLUG}>
      <QrProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “The fundamental problem of communication is that of reproducing at one point either exactly or approximately a message
            selected at another point.”
          </p>
          <p className="mt-1 text-sm">Claude Shannon, A Mathematical Theory of Communication (1948)</p>
          <p className="mt-2 text-sm italic text-pretty">
            A QR code is that problem printed in ink, which is why a large share of it is error correction, not data.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <QrSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="grid-of-bits" title="A grid of bits">
              <p>
                A QR (Quick Response) code is a black-and-white grid that encodes data as bits: a black square is 1, a white square is 0.
                A scanner photographs the grid, converts it to binary, and decodes that binary into text: a URL, a string, contact info.
                The sim beside this text is a real encoder (versions 1 to 3, byte mode), so everything below is something you can type
                into it.
              </p>
              <Analogy items={MORSE_ANALOGY} />
            </Section>

            <Section id="anatomy" title="Anatomy of the grid">
              <p>
                Switch the sim to <strong>Layers</strong> and each kind of module gets its own colour. Only part of the grid is the
                message; the rest exists so a scanner can find, straighten and read it:
              </p>
              <DataTable columns={["Part", "What it is", "What it is for"]} rows={ANATOMY} />
              <Row>
                <Show action={{ type: "set", patch: { text: "Hello", level: "L", view: "layers" } }}>Show me: a version 1 code (no alignment)</Show>
                <Show action={{ type: "set", patch: { text: "https://example.com", level: "M", view: "layers" } }}>Show me: a version 2 code</Show>
              </Row>
              <p>
                The code picks the <strong>smallest version that holds the text</strong>: version 1 is 21×21 modules, and each version
                adds 4 modules per side up to version 40 (177×177). Add a few characters at the cut-off and the whole grid jumps a size.
              </p>
            </Section>

            <Section id="codewords" title="From text to codewords" collapsible>
              <p>
                Text becomes bytes (UTF-8), the bytes get a 4-bit <strong>mode</strong> indicator (numeric, alphanumeric, byte or Kanji, each
                packing bits at a different efficiency; this sim uses byte) and a length, then a terminator and padding up to the
                version’s capacity. Everything is grouped into <strong>8-bit codewords</strong>, and the bits are laid into the free modules
                in a zigzag of two-column strips, starting at the bottom-right corner and moving upward.
              </p>
              <CodewordsView />
            </Section>

            <Section id="error-correction" title="Error correction: Reed-Solomon">
              <p>
                The green codewords are redundancy computed with <strong>Reed-Solomon</strong>, the same math used on CDs and DVDs to
                tolerate scratches. The data codewords are treated as a polynomial over GF(256), a number system where every byte is one
                value and add and multiply stay inside a byte, and the ECC codewords are the remainder when it is divided by a fixed
                generator polynomial.
              </p>
              <CodeBlock language="kotlin" caption="Reed-Solomon encoding of one block" code={RS_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>The budget:</strong> with <em>n</em> ECC codewords, a block repairs up to <strong>n ÷ 2</strong> wrong
                    codewords at unknown positions, or <em>n</em> if the positions are known (an erasure, such as a logo you placed
                    yourself).
                  </>,
                  <>
                    <strong>Codewords, not area:</strong> one codeword is 8 modules, so eight flipped modules inside a single codeword cost
                    one unit of budget, and eight flipped in eight codewords cost eight. The headline “7% / 15% / 25% / 30%” is the share
                    of codewords the code can restore.
                  </>,
                  <>
                    <strong>Blocks:</strong> larger codes split their codewords into several blocks, each with its own RS code, and
                    interleave them so a local smudge is spread across blocks. The budget is then <em>per block</em>, as in the version
                    3-Q and 3-H rows below.
                  </>,
                ]}
              />
              <DataTable columns={["Version-level", "Grid", "Bytes of text", "ECC codewords", "Fixable per block"]} rows={LEVEL_TABLE} />
              <Row>
                <Show action={{ type: "set", patch: { text: "https://example.com", level: "H", logo: 30, view: "scan" } }}>
                  Show me: a 30% logo at level H
                </Show>
                <Show action={{ type: "set", patch: { text: "https://example.com", level: "L", logo: 30, view: "scan" } }}>
                  Show me: the same logo at level L
                </Show>
              </Row>
              <Callout tone="side">
                “Scuff” flips six random modules, which usually land in six different codewords. Click a square in the strip under the
                code to damage one specific codeword, and keep going until the decoder gives up: it fails on the first codeword past the
                budget, not gradually.
              </Callout>
            </Section>

            <Section id="locating" title="When ECC doesn’t help">
              <p>
                Reed-Solomon only runs after the scanner has found the code and learned how to read it. Two things sit outside its
                protection:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>The finder patterns.</strong> A scanner locates one by looking along a line for dark:light:dark:light:dark in
                    the ratio 1:1:3:1:1. If the middle rows and columns of any one of the three are wrecked, no line matches and the scan
                    fails with the ECC untouched.
                  </>,
                  <>
                    <strong>The format information.</strong> It has its own small error-correcting code and is stored twice, so a few
                    flipped bits are repaired, but not unlimited ones.
                  </>,
                ]}
              />
              <Row>
                <Show action={{ type: "set", patch: { text: "Hello", level: "H", view: "layers", logo: 0 } }}>Show me: a level H code to wreck</Show>
              </Row>
              <p>Click the dark modules on a finder’s middle rows and watch the verdict change with nothing else touched.</p>
            </Section>

            <Section id="masking" title="Masking" collapsible>
              <p>
                Before printing, the encoder XORs the data and ECC modules with one of <strong>8 fixed patterns</strong>, so the code
                has no big blank areas, long stripes, or accidental finder-like shapes that would confuse a scanner. It tries all eight,
                scores each, and keeps the lowest; the mask number goes into the format information, so the scanner can undo it.
              </p>
              <CodeBlock language="kotlin" caption="Masks and the penalty" code={MASK_CODE} />
              <MaskSim />
            </Section>

            <Section id="analogy" title="The whole thing, as an analogy">
              <Analogy items={WHOLE_ANALOGY} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="Which error-correction level?">
          <p className="max-w-3xl">
            Higher levels survive more damage but spend more codewords on it, so the same text needs a bigger, denser code.
          </p>
          <DecisionTable options={LEVEL_OPTIONS} rows={LEVEL_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default to M. Use Q or H when damage or a logo is expected, and L only for clean screens where size matters.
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
                  <Link href="/concepts/zip-file-format/" className={link}>
                    The ZIP file format
                  </Link>
                  : the opposite trade. A ZIP’s CRC-32 only <em>detects</em> corruption; a QR’s Reed-Solomon code also <em>repairs</em> it,
                  at the cost of many extra bytes.
                </>,
                <>
                  <Link href="/concepts/authentication/" className={link}>
                    Authentication
                  </Link>
                  : authenticator-app enrolment shows the shared secret as a QR code, which is why a screenshot of it is the secret.
                </>,
                <>
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    The write-ahead log
                  </Link>
                  : checksums on every record, the same “detect damage, don’t trust the bytes” instinct.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </QrProvider>
    </ConceptPage>
  );
}
