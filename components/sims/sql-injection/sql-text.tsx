import type { MarkedToken, TokenRole } from "@/lib/sim/sql-injection";
import { cn } from "@/lib/utils";

const ROLE_STYLE: Record<TokenRole, string> = {
  code: "",
  data: "rounded-sm bg-flow-success/20 text-flow-success",
  injected: "rounded-sm bg-flow-failure/20 font-medium text-flow-failure",
};

export const ROLE_LEGEND = [
  { label: "the developer’s SQL", colour: "var(--foreground)" },
  { label: "input kept as data", colour: "var(--flow-success)" },
  { label: "input parsed as SQL", colour: "var(--flow-failure)" },
] as const;

/**
 * The SQL text exactly as the parser receives it, with each token shaded by where its characters
 * came from. Anything the lexer could not consume (an unterminated quote) is underlined as the error.
 */
export function SqlText({ sql, tokens }: { sql: string; tokens: MarkedToken[] }) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  tokens.forEach((t, i) => {
    if (t.start > cursor) parts.push(sql.slice(cursor, t.start));
    parts.push(
      <span key={i} className={cn("px-px", ROLE_STYLE[t.role])}>
        {t.text}
      </span>,
    );
    cursor = t.end;
  });
  if (cursor < sql.length) {
    parts.push(
      <span key="rest" className="rounded-sm bg-flow-failure/20 text-flow-failure underline decoration-wavy underline-offset-2">
        {sql.slice(cursor)}
      </span>,
    );
  }
  return <code className="font-mono text-xs leading-6 break-all whitespace-pre-wrap">{parts}</code>;
}
