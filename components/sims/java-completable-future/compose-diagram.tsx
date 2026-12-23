"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";

type Op = "apply" | "compose" | "nested" | "combine";

const OPS: { value: Op; label: string }[] = [
  { value: "apply", label: "thenApply" },
  { value: "compose", label: "thenCompose" },
  { value: "nested", label: "thenApply + async fn" },
  { value: "combine", label: "thenCombine" },
];

type Box = { x: number; y: number; w: number; text: string; tone: "cf" | "fn" | "bad" };

const SCENES: Record<Op, { boxes: Box[]; arrows: [number, number][]; caption: string; code: string }> = {
  apply: {
    boxes: [
      { x: 6, y: 30, w: 98, text: "CF<User>", tone: "cf" },
      { x: 121, y: 30, w: 98, text: "User → String", tone: "fn" },
      { x: 236, y: 30, w: 98, text: "CF<String>", tone: "cf" },
    ],
    arrows: [
      [0, 1],
      [1, 2],
    ],
    code: "user.thenApply { it.name }",
    caption: "map: a plain function on the value. Use it for quick, non-blocking transformations.",
  },
  compose: {
    boxes: [
      { x: 6, y: 30, w: 98, text: "CF<User>", tone: "cf" },
      { x: 121, y: 30, w: 98, text: "User → CF<Orders>", tone: "fn" },
      { x: 236, y: 30, w: 98, text: "CF<Orders>", tone: "cf" },
    ],
    arrows: [
      [0, 1],
      [1, 2],
    ],
    code: "user.thenCompose { fetchOrdersAsync(it) }",
    caption: "flatMap: the function starts another async step, and thenCompose flattens the result into one future.",
  },
  nested: {
    boxes: [
      { x: 6, y: 30, w: 98, text: "CF<User>", tone: "cf" },
      { x: 121, y: 30, w: 98, text: "User → CF<Orders>", tone: "fn" },
      { x: 236, y: 30, w: 98, text: "CF<CF<Orders>>", tone: "bad" },
    ],
    arrows: [
      [0, 1],
      [1, 2],
    ],
    code: "user.thenApply { fetchOrdersAsync(it) }  // wrong",
    caption: "The mistake: thenApply wraps whatever the function returns, so you get a future of a future. Its outer join() returns before the orders arrive.",
  },
  combine: {
    boxes: [
      { x: 6, y: 8, w: 98, text: "CF<Orders>", tone: "cf" },
      { x: 6, y: 52, w: 98, text: "CF<Prices>", tone: "cf" },
      { x: 121, y: 30, w: 98, text: "(o, p) → Page", tone: "fn" },
      { x: 236, y: 30, w: 98, text: "CF<Page>", tone: "cf" },
    ],
    arrows: [
      [0, 2],
      [1, 2],
      [2, 3],
    ],
    code: "orders.thenCombine(prices) { o, p -> page(o, p) }",
    caption: "zip: two independent futures, one function once both are done. It waits for both even if one fails first.",
  },
};

const H = 82;
const BOX_H = 22;

/** thenApply vs thenCompose vs thenCombine, and the nested future you get by mixing them up. */
export function ComposeDiagram() {
  const [op, setOp] = useState<Op>("apply");
  const scene = SCENES[op];
  const colour = (t: Box["tone"]) => (t === "cf" ? "var(--flow-primary)" : t === "fn" ? "var(--flow-side)" : "var(--flow-failure)");
  return (
    <SimFrame label="map, flatMap, zip" controls={<OptionPicker label="Method" options={OPS} value={op} onChange={setOp} />}>
      <svg viewBox={`0 0 340 ${H}`} className="mt-3 block w-full" role="img" aria-label={`${scene.code}: ${scene.caption}`}>
        <defs>
          <marker id="cf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L8,4 L0,8 z" className="fill-muted-foreground" />
          </marker>
        </defs>
        {scene.arrows.map(([a, b]) => {
          const A = scene.boxes[a];
          const B = scene.boxes[b];
          return (
            <line
              key={`${a}-${b}`}
              x1={A.x + A.w}
              y1={A.y + BOX_H / 2}
              x2={B.x - 2}
              y2={B.y + BOX_H / 2}
              className="stroke-muted-foreground"
              strokeWidth={1}
              markerEnd="url(#cf-arrow)"
            />
          );
        })}
        {scene.boxes.map((b) => (
          <g key={b.text + b.y}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={BOX_H}
              rx={5}
              fill={`color-mix(in oklab, ${colour(b.tone)} 14%, transparent)`}
              stroke={colour(b.tone)}
              strokeDasharray={b.tone === "fn" ? "3 2" : undefined}
            />
            <text x={b.x + b.w / 2} y={b.y + 14.5} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
              {b.text}
            </text>
          </g>
        ))}
      </svg>
      <p className="mt-2 font-mono text-xs [overflow-wrap:anywhere]">{scene.code}</p>
      <p className="mt-1 text-xs text-muted-foreground">{scene.caption}</p>
    </SimFrame>
  );
}
