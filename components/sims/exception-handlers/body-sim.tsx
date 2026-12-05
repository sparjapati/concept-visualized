"use client";

import { useState } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { Switch } from "@/components/ui/switch";
import { clientBody, resolve } from "@/lib/sim/exception-handlers";
import { cn } from "@/lib/utils";
import { WRITER_LABEL, statusTone } from "./handler-sim";
import { useHandlers } from "./store";

/** The body the client receives for the case set in the main sim: ProblemDetail, /error's default body, or nothing. */
export function BodySim() {
  const { state } = useHandlers();
  const [includeMessage, setIncludeMessage] = useState(false);
  const run = resolve(state);
  const body = clientBody(run, { includeMessage });
  const errorPage = run.body === "error-default";

  return (
    <SimFrame
      label="What the client receives"
      meta={run.status === null ? "no response" : `HTTP ${run.status}`}
      footnote="Follows the case chosen in the sim above. 5xx handler bodies are always generic; /error hides the message unless you opt in."
    >
      <div className={cn("mt-3 rounded-lg border px-3 py-2.5", statusTone(run.status))}>
        <p className="text-xs">
          Body written by <strong>{WRITER_LABEL[run.writer]}</strong>
          {body ? <span className="font-mono text-muted-foreground"> · {body.contentType}</span> : null}
        </p>
        <div aria-live="polite">
          {body?.json ? (
            <pre className="mt-2 overflow-x-auto rounded-md bg-background/70 p-2 font-mono text-[11px] leading-5">{JSON.stringify(body.json, null, 2)}</pre>
          ) : (
            <p className="mt-2 rounded-md bg-background/70 p-2 font-mono text-[11px] leading-5 text-muted-foreground">{body ? "(no JSON body)" : "(nothing: the caller already got its response)"}</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground text-pretty">
            {body?.note ?? "An @Async method runs after the request thread finished, so the failure shows up only in the logs."}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Switch id="include-message" size="sm" checked={includeMessage} disabled={!errorPage} onCheckedChange={setIncludeMessage} />
        <label htmlFor="include-message" className={cn("text-xs", !errorPage && "text-muted-foreground")}>
          <code className="font-mono text-[11px]">server.error.include-message=always</code>
          {errorPage ? "" : " (only matters when /error writes the body)"}
        </label>
      </div>
    </SimFrame>
  );
}
