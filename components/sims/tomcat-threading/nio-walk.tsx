"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { nioFrames, type NioRole } from "@/lib/sim/tomcat-threading";
import { cn } from "@/lib/utils";

const FRAMES = nioFrames();

const BOXES: { role: NioRole; label: string; sub: string }[] = [
  { role: "client", label: "Client", sub: "keep-alive socket" },
  { role: "backlog", label: "OS backlog", sub: "accept-count 100" },
  { role: "acceptor", label: "Acceptor", sub: "1 thread, accept()" },
  { role: "poller", label: "Poller", sub: "epoll_wait()" },
  { role: "queue", label: "Task queue", sub: "unbounded" },
  { role: "worker", label: "Workers", sub: "threads.max 200" },
];

/** One connection and one request through the acceptor, poller and worker pool, a step at a time. */
export function NioWalk() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { target: ref, initialStep: 0, intervalMs: 2600 });
  const f = FRAMES[player.step];

  return (
    <SimFrame
      ref={ref}
      label="Inside the NIO connector"
      meta={f.title}
      controls={<StepPlayer player={player} label="Step" />}
      footnote="Lit boxes are the ones doing something in this step. Only the workers ever run your code."
    >
      <ol className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Connector components">
        {BOXES.map((b) => {
          const on = f.active.includes(b.role);
          return (
            <li
              key={b.role}
              className={cn(
                "rounded-lg border px-2 py-1.5 text-center transition-colors motion-reduce:transition-none",
                on ? "border-flow-primary bg-flow-primary/10" : "text-muted-foreground",
              )}
            >
              <p className="text-xs font-medium">{b.label}</p>
              <p className="font-mono text-[10px] leading-3">{b.sub}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 min-h-[5.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {f.caption}
      </p>
    </SimFrame>
  );
}
