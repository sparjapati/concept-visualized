/** Physics for the "concept completed" confetti: two party poppers firing from the bottom corners. */

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rotation in radians and how fast it spins. */
  angle: number;
  spin: number;
  size: number;
  colour: number;
};

/** How long the burst runs before the canvas is removed. */
export const CONFETTI_MS = 2.4 * 1000;
const GRAVITY = 1400; // px/s²
const DRAG = 0.9; // velocity kept per second, so pieces flutter down instead of falling like stones

/** `count` pieces split between the two bottom corners, aimed up and inwards, on a `width` × `height` screen. */
export function popperBurst(count: number, width: number, height: number, colours: number, random: () => number = Math.random): Particle[] {
  const speedScale = Math.max(height, 500);
  return Array.from({ length: count }, (_, i) => {
    const left = i % 2 === 0;
    // Between 50° and 80° above the horizontal, leaning towards the middle of the screen.
    const elevation = ((50 + random() * 30) * Math.PI) / 180;
    const speed = speedScale * (1.1 + random() * 0.9);
    return {
      x: left ? 0 : width,
      y: height,
      vx: Math.cos(elevation) * speed * (left ? 1 : -1),
      vy: -Math.sin(elevation) * speed,
      angle: random() * Math.PI * 2,
      spin: (random() - 0.5) * 12,
      size: 6 + random() * 6,
      colour: Math.floor(random() * colours),
    };
  });
}

/** Advances every piece by `dt` seconds. */
export function stepConfetti(particles: Particle[], dt: number): void {
  const keep = Math.pow(DRAG, dt);
  for (const p of particles) {
    p.vx *= keep;
    p.vy = p.vy * keep + GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
  }
}
