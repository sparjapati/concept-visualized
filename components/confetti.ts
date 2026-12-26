import { CONFETTI_MS, popperBurst, stepConfetti } from "@/lib/confetti";

const FALLBACK_COLOURS = ["#16a34a", "#1f6fd6", "#ea580c", "#dc2626"];

/** The site's flow colours, read from the theme so the confetti matches light or dark mode. */
function themeColours(): string[] {
  const style = getComputedStyle(document.documentElement);
  const colours = ["--flow-success", "--flow-primary", "--flow-side", "--entity-4", "--entity-5"]
    .map((name) => style.getPropertyValue(name).trim())
    .filter(Boolean);
  return colours.length > 0 ? colours : FALLBACK_COLOURS;
}

/**
 * A full-screen party-popper burst on a canvas over the page. It ignores the pointer, is hidden from screen readers
 * and removes itself when done. A one-off UI flourish, not a simulation, so it runs on its own animation frames
 * rather than the site's sim clock; callers skip it under reduced motion.
 */
export function fireConfetti(): void {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:60";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  const colours = themeColours();
  const particles = popperBurst(width < 640 ? 90 : 160, width, height, colours.length);
  let start: number | null = null;
  let last = 0;

  const frame = (now: number) => {
    start ??= now;
    const elapsed = now - start;
    stepConfetti(particles, Math.min((now - (last || now)) / 1000, 1 / 30));
    last = now;
    ctx.clearRect(0, 0, width, height);
    // Fade out over the last quarter.
    ctx.globalAlpha = Math.min(1, (CONFETTI_MS - elapsed) / (CONFETTI_MS / 4));
    for (const p of particles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = colours[p.colour];
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (elapsed < CONFETTI_MS) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
