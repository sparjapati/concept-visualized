/**
 * A maskable icon's canvas: the platform may crop it to any shape, but everything inside the
 * central circle (radius 40% of the width) always survives.
 */
export function MaskableSafeZone() {
  const shapes = [
    { label: "circle", clip: <circle cx={50} cy={50} r={50} /> },
    { label: "squircle", clip: <rect x={0} y={0} width={100} height={100} rx={30} /> },
    { label: "teardrop", clip: <path d="M50 0 H100 V50 A50 50 0 1 1 50 0 Z" /> },
  ];
  return (
    <figure className="rounded-xl border bg-card p-4">
      <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-4">
        <div className="text-center">
          <svg viewBox="0 0 100 100" className="mx-auto w-full max-w-24" role="img" aria-label="Full maskable canvas with the safe-zone circle marked">
            <rect width={100} height={100} className="fill-flow-primary/25" />
            <circle cx={50} cy={50} r={40} className="fill-flow-primary/30 stroke-flow-primary" strokeDasharray="3 2" />
            <text x={50} y={54} textAnchor="middle" className="fill-foreground font-mono text-[10px]">
              safe
            </text>
          </svg>
          <p className="mt-1 text-xs text-muted-foreground">full canvas</p>
        </div>
        {shapes.map((s) => (
          <div key={s.label} className="text-center">
            <svg viewBox="0 0 100 100" className="mx-auto w-full max-w-24" role="img" aria-label={`Cropped to a ${s.label}: the safe zone is untouched`}>
              <defs>
                <clipPath id={`pwa-mask-${s.label}`}>{s.clip}</clipPath>
              </defs>
              <g clipPath={`url(#pwa-mask-${s.label})`}>
                <rect width={100} height={100} className="fill-flow-primary/25" />
                <circle cx={50} cy={50} r={40} className="fill-flow-primary/30 stroke-flow-primary" strokeDasharray="3 2" />
              </g>
            </svg>
            <p className="mt-1 text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 text-xs text-muted-foreground text-pretty">
        A maskable icon fills its whole square with background; the launcher crops it to its own shape. Keep the logo inside the circle of
        radius 40% of the width (dashed), which every mask leaves intact.
      </figcaption>
    </figure>
  );
}
