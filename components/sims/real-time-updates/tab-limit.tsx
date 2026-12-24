"use client";

import { useId, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { HTTP1_CONNECTIONS_PER_DOMAIN, sseTabs, type TabProtocol } from "@/lib/sim/real-time-updates";
import { cn } from "@/lib/utils";

const MAX_TABS = 10;

/** Several tabs of one site, each opening an EventSource, over HTTP/1.1 or HTTP/2. */
export function TabLimit() {
  const [tabs, setTabs] = useState(7);
  const [protocol, setProtocol] = useState<TabProtocol>("http1");
  const sliderId = useId();
  const out = sseTabs(tabs, protocol);

  return (
    <SimFrame
      label="One site, several tabs"
      meta={protocol === "http1" ? "HTTP/1.1" : "HTTP/2"}
      controls={
        <>
          <OptionPicker
            label="Protocol to the site"
            options={[
              { value: "http1", label: "HTTP/1.1" },
              { value: "http2", label: "HTTP/2" },
            ]}
            value={protocol}
            onChange={setProtocol}
          />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="w-24 shrink-0 text-xs font-medium">
              Open tabs
            </span>
            <Slider
              aria-labelledby={sliderId}
              aria-valuetext={`${tabs} tabs`}
              className="min-w-16 flex-1"
              min={1}
              max={MAX_TABS}
              step={1}
              value={tabs}
              onValueChange={(v) => setTabs(singleValue(v))}
            />
            <span className="w-8 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {tabs}
            </span>
          </div>
        </>
      }
      footnote={`Chrome and Firefox allow ${HTTP1_CONNECTIONS_PER_DOMAIN} HTTP/1.1 connections per domain, shared by all tabs (MDN). Over HTTP/2 the tabs share one connection and each stream counts against the server’s SETTINGS_MAX_CONCURRENT_STREAMS (RFC 9113 recommends at least 100).`}
    >
      <ul className="mt-3 grid grid-cols-5 gap-1.5" aria-label={`${out.streaming} tabs streaming, ${out.stalled} stalled`}>
        {Array.from({ length: tabs }, (_, i) => {
          const ok = i < out.streaming;
          return (
            <li
              key={i}
              className={cn(
                "rounded-md border px-0.5 py-1.5 text-center font-mono text-[9px]",
                ok ? "border-flow-success/50 bg-flow-success/10 text-flow-success" : "border-flow-failure/50 bg-flow-failure/10 text-flow-failure",
              )}
            >
              tab {i + 1}
              <span className="block">{ok ? "streaming" : "stalled"}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {protocol === "http1" ? (
          <>
            {out.connections} TCP connection{out.connections === 1 ? "" : "s"} to the site, each held by one stream.{" "}
            {out.stalled > 0 ? (
              <strong className="text-flow-failure">
                {out.stalled} tab{out.stalled === 1 ? "" : "s"} wait{out.stalled === 1 ? "s" : ""} for a free connection, and so does
                every other request to the site: fetches, images, the page itself.
              </strong>
            ) : out.otherRequestsBlocked ? (
              <strong className="text-flow-failure">Every connection is now a stream: any other request to the site has to wait.</strong>
            ) : (
              <>{HTTP1_CONNECTIONS_PER_DOMAIN - out.connections} connection slot(s) left for everything else on the site.</>
            )}
          </>
        ) : (
          <>
            1 TCP connection carries all {out.streaming} streams side by side, and other requests are more streams on it. Nothing
            waits.
          </>
        )}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "stream open", colour: "var(--flow-success)", shape: "square" },
          { label: "waiting for a connection", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}
