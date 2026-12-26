/** Text and data for the QR codes page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import { LEVELS, blockInfo, capacityBytes, sizeOf } from "@/lib/sim/qr";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const MORSE_ANALOGY: AnalogyItem[] = [
  { analogy: "Morse code sends dots and dashes one after another in time", stands_for: "a QR code sends bits, but laid out across a grid in space" },
  { analogy: "a dot or a dash", stands_for: "one module, a black square (1) or a white square (0)" },
  { analogy: "the listener decodes the beeps back into letters", stands_for: "the scanner turning the photographed grid into bits, then into text" },
];

export const ANATOMY: DataTableRow[] = [
  row(
    "finder",
    <strong key="s">Finder patterns</strong>,
    "Three identical nested squares in the top-left, top-right and bottom-left corners",
    "Position, size and rotation, from any angle. The 1:1:3:1:1 dark-light ratio shows up on a scanline through the centre however the photo is tilted, like three tripod legs fixing a position",
  ),
  row(
    "alignment",
    <strong key="s">Alignment patterns</strong>,
    "A smaller 5×5 bullseye, from version 2 up (version 1 has none; version 7 and up have several)",
    "Corrects perspective distortion on curved surfaces or angled photos, since three corners alone can't tell a bent code from a flat one",
  ),
  row(
    "timing",
    <strong key="s">Timing patterns</strong>,
    "Two alternating dark/light lines, along row 6 and column 6, between the finders",
    "Marks where one module ends and the next begins, like tick marks on a ruler",
  ),
  row(
    "format",
    <strong key="s">Format information</strong>,
    "15 bits, stored twice (around the top-left finder, and split between the other two), protected by a BCH code",
    "The error-correction level and the mask number. Without it the scanner can't unmask or know how many ECC codewords to expect, so it is stored twice and survives a few flipped bits",
  ),
  row(
    "data",
    <strong key="s">Data and ECC codewords</strong>,
    "Everything else: 8-bit codewords laid in a zigzag of two-column strips from the bottom-right corner",
    "The payload, then the Reed-Solomon redundancy that repairs damage to it",
  ),
  row(
    "quiet",
    <strong key="s">Quiet zone</strong>,
    "A blank border four modules wide around the code",
    "Lets the scanner see where the code starts instead of merging with whatever is printed around it",
  ),
];

export const RS_CODE = `// The ECC codewords of one block: the remainder of data(x) * x^degree divided by the generator polynomial,
// with every multiply and add done in GF(256) (add is XOR; the reduction polynomial is x^8+x^4+x^3+x^2+1).
fun rsEncode(data: List<Int>, degree: Int): List<Int> {
    val generator = rsGenerator(degree)          // (x - a^0)(x - a^1)...(x - a^(degree-1))
    val remainder = MutableList(degree) { 0 }
    for (byte in data) {
        val factor = byte xor remainder.removeFirst()
        remainder.add(0)
        for (i in 0 until degree) remainder[i] = remainder[i] xor gfMul(generator[i], factor)
    }
    return remainder                              // appended after the data codewords
}`;

export const LEVEL_TABLE: DataTableRow[] = LEVELS.flatMap((level) =>
  [1, 2, 3].map((version) => {
    const info = blockInfo(version, level);
    return row(
      `${version}-${level}`,
      <span key="s" className="font-mono">{`${version}-${level}`}</span>,
      `${sizeOf(version)}×${sizeOf(version)}`,
      String(capacityBytes(version, level)),
      `${info.totalEcc} (${info.blocks === 1 ? "1 block" : `${info.blocks} blocks of ${info.ecc}`})`,
      String(info.correctable),
    );
  }),
);

const L = "L (~7%)";
const M = "M (~15%)";
const Q = "Q (~25%)";
const H = "H (~30%)";
export const LEVEL_OPTIONS = [L, M, Q, H];

export const LEVEL_ROWS: DecisionRow[] = [
  {
    question: "How likely is damage?",
    answers: { [L]: "Almost none", [M]: "Light wear", [Q]: "Heavy handling", [H]: "Harsh conditions or a deliberate overlay" },
    examples: {
      [L]: "A code shown on a screen at a conference talk",
      [M]: "A paper ticket that rides in a pocket",
      [Q]: "A parcel label that gets scuffed in transit",
      [H]: "A code on a factory part, or one with a logo over the centre",
    },
  },
  {
    question: "How much data must fit?",
    answers: { [L]: "As much as possible, or the smallest, simplest code", [M]: "A typical amount", [Q]: "A moderate amount", [H]: "Short text only" },
    examples: {
      [L]: "A contact card that must still scan when printed small",
      [M]: "A URL on a poster",
      [Q]: "A short order id on a label",
      [H]: "A 20-character part number",
    },
  },
  {
    question: "Can the reader just try again?",
    answers: { [L]: "Yes, from a clean screen", [M]: "Usually", [Q]: "Rarely", [H]: "No: the damaged code is the only copy" },
    examples: {
      [L]: "A Wi-Fi join code on a TV",
      [M]: "A menu card at a restaurant table",
      [Q]: "An outdoor sticker on a lamp-post",
      [H]: "A serial engraved on a component",
    },
  },
];

export const MASK_CODE = `// 8 candidate masks; the encoder scores each on 4 rules and prints the lowest.
val masks: List<(x: Int, y: Int) -> Boolean> = listOf(
    { x, y -> (x + y) % 2 == 0 },
    { _, y -> y % 2 == 0 },
    { x, _ -> x % 3 == 0 },
    { x, y -> (x + y) % 3 == 0 },
    // ... 4 more
)
fun penalty(grid: Grid): Int =
    longRuns(grid) * 3 +              // 5+ same-colour modules in a row or column
    sameColourBlocks(grid) * 3 +      // 2x2 blocks of one colour
    finderLikeShapes(grid) * 40 +     // 1:1:3:1:1 with 4 light modules beside it
    balancePenalty(grid)              // 10 per 5% the dark share strays from 50%`;

export const WHOLE_ANALOGY: AnalogyItem[] = [
  { analogy: "a jigsaw-puzzle photo of a sentence", stands_for: "the grid encoding the text" },
  { analogy: "with spare puzzle pieces baked in", stands_for: "the Reed-Solomon codewords" },
  { analogy: "three landmark pieces telling you which way is up and how big the picture is", stands_for: "the finder patterns" },
  { analogy: "a ruler printed along the edge saying how wide each piece is", stands_for: "the timing patterns" },
  { analogy: "a note on the box lid saying how many spares there are and how the picture was shuffled", stands_for: "the format information (level and mask)" },
  { analogy: "if a piece is missing or smudged, the spares let you rebuild the whole sentence", stands_for: "error correction" },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>A QR code is bits on a grid: <strong>finders</strong> to locate it, <strong>timing</strong> and <strong>alignment</strong> to read it straight, <strong>format bits</strong> to say how to read it, then the codewords.</>,
  <>A large share of a code is <strong>redundancy</strong>: at level H in version 1, 17 of the 26 codewords are Reed-Solomon ECC.</>,
  <>Reed-Solomon fixes up to <strong>ECC ÷ 2</strong> wrong codewords at unknown places (twice as many if the places are known). It counts <strong>codewords, not area</strong>: damage packed into few codewords is cheap, the same area spread out is not.</>,
  <>Higher level means a bigger, denser code for the same text: <strong>default to M</strong>, use Q or H when damage or a logo is expected, and L only for clean screens.</>,
  <>The <strong>mask</strong> only exists to avoid patterns that confuse scanners; every mask decodes, and its number is stored in the format bits.</>,
  <>Damage to the <strong>finders</strong> or both copies of the <strong>format bits</strong> can fail a scan that has plenty of ECC left, because the decoder never gets to run.</>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Printing the code flush against other artwork",
    consequence:
      "The standard asks for a quiet zone of four light modules on every side; without it, nearby graphics run into the finder patterns’ 1:1:3:1:1 ratio and scanners can’t lock on. Keep the margin clear, and count it in the print size.",
  },
  {
    mistake: "Light modules on a dark background, or low contrast",
    consequence:
      "Scanners look for dark finders on a light field; inverted or pale brand-coloured codes fail on some readers even when your phone scans them. Use dark on light with strong contrast, and test on several scanner apps.",
  },
  {
    mistake: "Encoding a long tracking URL straight into the code",
    consequence:
      "Every extra character can push the code up a version, so at the same print size each module gets smaller and harder to read from a distance or on a crumpled flyer. Encode a short URL on your own domain and put the tracking parameters behind its redirect.",
  },
  {
    mistake: "Printing a URL you can’t change later",
    consequence:
      "Once 10,000 flyers are out, the code points where it points; if the page moves or a third-party “dynamic QR” service shuts down or lapses, every copy breaks. Point at a path on a domain you control and redirect from there.",
  },
  {
    mistake: "Missing that uppercase text can use the smaller alphanumeric mode",
    consequence:
      "Alphanumeric mode packs two characters into 11 bits instead of 16, but only covers digits, A–Z, space and $%*+-./: so a lowercase URL falls back to byte mode. A URL’s scheme and host are case-insensitive, so HTTPS://EXAMPLE.COM/ fits in a smaller code; its path usually isn’t, so check before uppercasing it.",
  },
  {
    mistake: "Opening a scanned URL without showing it first",
    consequence:
      "A sticker over a parking-meter code sends people to a lookalike payment page (“quishing”), and nothing in the pattern looks wrong. A scanner should show the full domain before opening it, and payment flows should not start from a printed code alone.",
  },
];
