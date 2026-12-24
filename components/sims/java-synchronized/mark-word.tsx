import { cn } from "@/lib/utils";

type Field = { name: string; bits: number; tone?: "lock" | "hash" | "klass" | "biased" | "muted" };

/** 64-bit mark word layouts as markWord.hpp documents them (most significant bit first). */
const LAYOUTS: { title: string; note: string; fields: Field[] }[] = [
  {
    title: "JDK 17, a biased object (biased locking was off by default from JDK 15, but still in the code)",
    note: "A biased object stored its owner thread’s pointer in the header; the extra biased_lock bit told the two patterns apart.",
    fields: [
      { name: "JavaThread*", bits: 54, tone: "biased" },
      { name: "epoch", bits: 2, tone: "biased" },
      { name: "", bits: 1, tone: "muted" },
      { name: "age", bits: 4 },
      { name: "biased", bits: 1, tone: "biased" },
      { name: "lock", bits: 2, tone: "lock" },
    ],
  },
  {
    title: "JDK 26, default header (mark word + a separate class word)",
    note: "Unlocked or fast-locked, the identity hash and GC age stay in place; only the two tag bits change.",
    fields: [
      { name: "unused", bits: 22, tone: "muted" },
      { name: "hash", bits: 31, tone: "hash" },
      { name: "", bits: 4, tone: "muted" },
      { name: "age", bits: 4 },
      { name: "fwd", bits: 1 },
      { name: "lock", bits: 2, tone: "lock" },
    ],
  },
  {
    title: "JDK 25+, -XX:+UseCompactObjectHeaders (JEP 519; default in JDK 27 via JEP 534)",
    note: "The compressed class pointer moves into the mark word, so the whole header is 64 bits. Locking must never overwrite it.",
    fields: [
      { name: "klass", bits: 22, tone: "klass" },
      { name: "hash", bits: 31, tone: "hash" },
      { name: "", bits: 4, tone: "muted" },
      { name: "age", bits: 4 },
      { name: "fwd", bits: 1 },
      { name: "lock", bits: 2, tone: "lock" },
    ],
  },
];

const TONE: Record<NonNullable<Field["tone"]>, string> = {
  lock: "bg-flow-primary text-white",
  hash: "bg-muted",
  klass: "bg-flow-side/25",
  biased: "bg-flow-side/25",
  muted: "bg-background text-muted-foreground",
};

/** The object header's mark word in three layouts, the lock tag bits highlighted. */
export function MarkWord() {
  return (
    <figure className="space-y-4 rounded-xl border bg-card p-4">
      {LAYOUTS.map((l) => (
        <div key={l.title}>
          <p className="text-sm font-medium">{l.title}</p>
          <div className="mt-1.5 flex overflow-hidden rounded-md border font-mono text-[9px] leading-6" role="img" aria-label={`${l.title}: ${l.fields.map((f) => `${f.name || "unused"} ${f.bits} bits`).join(", ")}`}>
            {l.fields.map((f, i) => (
              <span
                key={i}
                className={cn("min-w-[22px] truncate border-r px-0.5 text-center last:border-r-0", f.tone ? TONE[f.tone] : "bg-muted/60")}
                style={{ flexGrow: f.bits, flexBasis: 0 }}
                title={`${f.name || "unused"}: ${f.bits} bit${f.bits === 1 ? "" : "s"}`}
              >
                {f.name ? `${f.name}:${f.bits}` : f.bits}
              </span>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{l.note}</p>
        </div>
      ))}
      <figcaption className="text-xs text-muted-foreground">
        Bit widths from HotSpot’s <code>markWord.hpp</code> at the <code>jdk-17-ga</code> and <code>jdk-26-ga</code> tags (64-bit VM). Widths are drawn
        roughly to scale, with small fields widened to stay readable. An implementation detail of HotSpot, not part of the Java language.
      </figcaption>
    </figure>
  );
}
