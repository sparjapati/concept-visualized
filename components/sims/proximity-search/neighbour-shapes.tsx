/** Squares have two neighbour distances (edge and corner); hexagons have one. Static SVG. */
export function NeighbourShapes() {
  const sq = 28;
  const hexR = 18;
  const hex = (cx: number, cy: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + hexR * Math.cos(a)).toFixed(1)},${(cy + hexR * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
  const w = Math.sqrt(3) * hexR;
  const hexCentres = [
    [0, 0],
    [w, 0],
    [-w, 0],
    [w / 2, 1.5 * hexR],
    [-w / 2, 1.5 * hexR],
    [w / 2, -1.5 * hexR],
    [-w / 2, -1.5 * hexR],
  ];
  return (
    <figure className="rounded-xl border p-4">
      <svg viewBox="0 0 320 130" className="mx-auto w-full max-w-md" role="img" aria-label="A square grid cell has 4 edge neighbours at distance 1 and 4 corner neighbours at about 1.41; a hexagon has 6 neighbours all at the same distance.">
        <g transform="translate(80 62)">
          {[-1, 0, 1].flatMap((dy) =>
            [-1, 0, 1].map((dx) => (
              <rect
                key={`${dx}${dy}`}
                x={dx * sq - sq / 2}
                y={dy * sq - sq / 2}
                width={sq}
                height={sq}
                className={dx === 0 && dy === 0 ? "fill-flow-primary/25 stroke-flow-primary" : "fill-none stroke-muted-foreground/50"}
              />
            )),
          )}
          {[-1, 0, 1].flatMap((dy) =>
            [-1, 0, 1]
              .filter((dx) => dx !== 0 || dy !== 0)
              .map((dx) => (
                <line
                  key={`l${dx}${dy}`}
                  x1={0}
                  y1={0}
                  x2={dx * sq}
                  y2={dy * sq}
                  className={dx !== 0 && dy !== 0 ? "stroke-flow-side" : "stroke-flow-primary"}
                  strokeWidth={1.5}
                />
              )),
          )}
          <text y={58} textAnchor="middle" fontSize={11} className="fill-muted-foreground">
            square: 1 and 1.41
          </text>
        </g>
        <g transform="translate(240 58)">
          {hexCentres.map(([x, y], i) => (
            <polygon key={i} points={hex(x, y)} className={i === 0 ? "fill-flow-primary/25 stroke-flow-primary" : "fill-none stroke-muted-foreground/50"} />
          ))}
          {hexCentres.slice(1).map(([x, y], i) => (
            <line key={`h${i}`} x1={0} y1={0} x2={x} y2={y} className="stroke-flow-primary" strokeWidth={1.5} />
          ))}
          <text y={62} textAnchor="middle" fontSize={11} className="fill-muted-foreground">
            hexagon: all 1
          </text>
        </g>
      </svg>
      <figcaption className="mt-2 text-sm text-muted-foreground">
        A square cell’s 8 neighbours sit at two distances (<span className="text-flow-primary">edge</span>,{" "}
        <span className="text-flow-side">corner</span>); a hexagon’s 6 neighbours all sit at the same distance, which is why H3 uses
        hexagons for “cells within k steps” and for smoothing values between neighbours.
      </figcaption>
    </figure>
  );
}
