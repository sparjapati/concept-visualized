import type { RefObject } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { colourOf } from "./geometry";

/** One chip per server with its key count and share, and a button to remove it. */
export function ServerChips({
  servers,
  counts,
  total,
  canRemove,
  onRemove,
  focusAfterRemove,
}: {
  servers: string[];
  counts: Record<string, number>;
  total: number;
  canRemove: boolean;
  onRemove: (server: string) => void;
  /** A removed chip's button unmounts, so focus moves here instead of to <body>. */
  focusAfterRemove: RefObject<HTMLElement | null>;
}) {
  return (
    <ul className="grid grid-cols-2 gap-2" aria-label="Servers">
      {servers.map((server) => (
        <li
          key={server}
          className="flex items-center gap-2 rounded-lg border bg-background py-1 pr-1 pl-2.5 text-sm dark:bg-input/20"
        >
          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colourOf(server) }} />
          <span className="font-mono font-semibold">{server}</span>
          <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {counts[server]}
            <span className="sr-only"> keys</span>
            <span aria-hidden> · {Math.round((counts[server] / total) * 100)}%</span>
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${server}`}
            disabled={!canRemove}
            onClick={() => {
              onRemove(server);
              // after the re-render, when e.g. a disabled "Add" button is enabled again
              requestAnimationFrame(() => focusAfterRemove.current?.focus());
            }}
            className="text-muted-foreground hover:text-flow-failure"
          >
            <X />
          </Button>
        </li>
      ))}
    </ul>
  );
}
