import { RING_SIZE, type HashRing } from "@/lib/sim/hash-ring";
import { angleOf, arcPath, colourOf } from "./geometry";

/** The ring's band, split into arcs: (previous vnode, this vnode] belongs to this vnode's server. */
export function RingArcs({
  ring,
  radius,
  strokeWidth,
  opacity,
}: {
  ring: HashRing;
  radius: number;
  strokeWidth: number;
  opacity: number;
}) {
  return ring.nodes.map((node, i) => {
    const prev = i === 0 ? ring.nodes[ring.nodes.length - 1].position - RING_SIZE : ring.nodes[i - 1].position;
    return (
      <path
        key={`arc-${node.server}-${node.replica}`}
        d={arcPath(radius, angleOf(prev), angleOf(node.position))}
        fill="none"
        stroke={colourOf(node.server)}
        strokeWidth={strokeWidth}
        strokeOpacity={opacity}
      />
    );
  });
}
