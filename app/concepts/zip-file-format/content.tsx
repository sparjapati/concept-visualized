/** Text and data for the ZIP file format page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const LZ77_ANALOGY: AnalogyItem[] = [
  { analogy: "instead of rewriting a paragraph you already wrote", stands_for: "a repeated byte sequence" },
  { analogy: "you scribble “same as 3 lines up, copy 12 words”", stands_for: "a (distance, length) pointer back into the output so far" },
  { analogy: "which is much shorter than the paragraph", stands_for: "the saving, bigger the longer the repeat" },
];

export const HUFFMAN_ANALOGY: AnalogyItem[] = [
  { analogy: "Morse code gives “E” a single dot", stands_for: "a frequent literal or pointer gets a short code" },
  { analogy: "and “Q” four symbols", stands_for: "a rare symbol gets a long code" },
  { analogy: "so the average message gets shorter", stands_for: "the whole stream shrinks without losing a bit" },
];

export const METHODS: DataTableRow[] = [
  row("deflate", <strong key="s">Deflate (8)</strong>, "LZ77 plus Huffman coding: the default almost everywhere"),
  row("stored", <strong key="s">Stored (0)</strong>, "No compression, chosen when it wouldn't help, such as JPEGs and already-compressed data"),
  row("newer", <strong key="s">bzip2, LZMA, Zstandard</strong>, "Newer methods the format allows, with less universal reader support"),
];

export const STRUCTURE: DataTableRow[] = [
  row(
    "local",
    <strong key="s">Local file header</strong>,
    <code key="c">PK 03 04</code>,
    "Name, compression method, compressed and uncompressed size, CRC-32. The file's data follows it directly",
  ),
  row(
    "central",
    <strong key="s">Central directory record</strong>,
    <code key="c">PK 01 02</code>,
    "A copy of those fields plus the byte offset of the local header, one per file, all gathered near the end",
  ),
  row(
    "eocd",
    <strong key="s">End of central directory (EOCD)</strong>,
    <code key="c">PK 05 06</code>,
    "A fixed 22-byte record: how many entries, how big the directory is, and where it starts. The very last thing in the file, apart from an optional comment",
  ),
];

export const BOX_ANALOGY: AnalogyItem[] = [
  { analogy: "a moving box where each item of clothing is vacuum-sealed separately", stands_for: "independent per-file compression" },
  { analogy: "a packing list taped inside the lid", stands_for: "the central directory" },
  { analogy: "which bag holds the blue shirt", stands_for: "an entry's local header and data" },
  { analogy: "and where it is in the box", stands_for: "its byte offset" },
  { analogy: "the lid is at the end, so you open the box from that side", stands_for: "the reader starts from the EOCD record" },
  { analogy: "a label on each bag giving its weight and a tamper check", stands_for: "the sizes and the CRC-32" },
  { analogy: "one big sealed block instead (what .tar.gz does) compresses better across items but can't be opened at one item", stands_for: "no random access" },
];

export const LOCATE_CODE = `// How a reader finds the directory: start at the end and look backwards for the EOCD signature.
fun findEocd(file: ByteArray): Eocd? {
    val lowest = maxOf(0, file.size - 22 - 0xFFFF)          // a comment can be up to 65,535 bytes
    for (at in file.size - 22 downTo lowest) {
        if (file.u32(at) != 0x06054B50) continue            // "PK" 05 06, little-endian
        val commentLength = file.u16(at + 20)
        if (at + 22 + commentLength == file.size) {         // its comment must reach exactly the end
            return Eocd(entries = file.u16(at + 10), cdSize = file.u32(at + 12), cdOffset = file.u32(at + 16))
        }
    }
    return null                                              // not a ZIP, or its tail is damaged
}`;

export const ZIP_OPTIONS = ["ZIP", ".tar.gz"];

export const ZIP_ROWS: DecisionRow[] = [
  {
    question: "Do you need one file out of a large archive?",
    answers: { ZIP: "Yes: read the directory and seek straight to it", [".tar.gz"]: "No: the stream must be decompressed from the start to reach it" },
    examples: {
      ZIP: "A user downloads a 2 GB asset bundle and opens one image from it",
      [".tar.gz"]: "A nightly backup that is only ever restored whole",
    },
  },
  {
    question: "Are there many small, similar files?",
    answers: { ZIP: "Each is compressed alone, so shared text repeats in every entry", [".tar.gz"]: "Repeats across files compress together, usually smaller" },
    examples: {
      ZIP: "A folder of unrelated photos and PDFs",
      [".tar.gz"]: "Ten thousand similar JSON config files or source files",
    },
  },
  {
    question: "Must it keep Unix permissions, owners and symlinks?",
    answers: { ZIP: "Only through optional extra fields with uneven tool support", [".tar.gz"]: "Natively" },
    examples: {
      ZIP: "A Windows user emailing a document set",
      [".tar.gz"]: "A Linux source release tarball, or a container image layer",
    },
  },
  {
    question: "Do you add files later?",
    answers: { ZIP: "Cheap: new data and a fresh directory go at the end", [".tar.gz"]: "Awkward: appending to a compressed stream means rewriting it" },
    examples: {
      ZIP: "An office app adding an attachment to its document file (.docx is a ZIP)",
      [".tar.gz"]: "A tarball written once by a build job",
    },
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>ZIP is two ideas: <strong>DEFLATE</strong> shrinks each file, and a <strong>container</strong> packs the entries with a table of contents.</>,
  <>DEFLATE is <strong>LZ77</strong> (replace repeats with (distance, length) pointers) plus <strong>Huffman coding</strong> (short codes for frequent symbols). It only helps where there is repetition: random or already-compressed data barely shrinks, so tools store it instead.</>,
  <>Every file is a <strong>local header plus its data</strong>; the <strong>central directory</strong> at the end lists them all with offsets, and a fixed <strong>EOCD</strong> record points at it.</>,
  <>A reader <strong>starts at the end</strong>: find the EOCD, read the directory, seek to one entry. That makes extracting a single file cheap, and it also means a damaged tail makes an intact archive unreadable.</>,
  <>The <strong>directory is the truth</strong>. Appending overwrites the old directory and writes a new one; deleting only removes a record and leaves the bytes as dead space until the archive is rewritten.</>,
  <>The <strong>CRC-32</strong> detects accidental corruption but is not a security check.</>,
  <>Choose ZIP for random access and later additions, and <code>.tar.gz</code> for whole-archive Unix distribution where cross-file compression and permissions matter.</>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Extracting entry names as paths without checking them",
    consequence:
      "An entry named ../../app/config.yml writes outside the target folder (the “Zip Slip” bug, found in many libraries in 2018). Resolve each name against the destination, normalise it, and refuse any result that doesn’t stay inside; refuse absolute paths and symlink entries too.",
  },
  {
    mistake: "Trusting the sizes the archive declares",
    consequence:
      "A small upload can expand to gigabytes (a zip bomb), and the header’s uncompressed size is just a number the attacker wrote. Count the bytes you actually decompress, and stop at a cap on total size, entry count and compression ratio.",
  },
  {
    mistake: "Validating with one parser and extracting with another",
    consequence:
      "A streaming reader walks the local headers from the front, while ZipFile and most tools trust the central directory; a crafted archive can show each a different set of files, so the scanner approves what the extractor never shows it. Check and extract with the same reader, driven by the central directory.",
  },
  {
    mistake: "Writing archives over 4 GiB or 65,535 entries without ZIP64",
    consequence:
      "The classic fields are 32-bit sizes and offsets and a 16-bit entry count, so larger archives need the ZIP64 extension; a tool that doesn’t write or read it produces or reports a truncated, corrupt archive. Use a library that supports ZIP64 (java.util.zip has since JDK 7) and test with a large archive.",
  },
  {
    mistake: "Writing non-ASCII file names without the UTF-8 flag",
    consequence:
      "Without general-purpose bit 11 set, the spec says names are in IBM code page 437, so “résumé.pdf” comes out garbled on another system. Write names as UTF-8 with the flag set, which modern libraries do by default.",
  },
];
