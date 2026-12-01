/**
 * Keeps a page's main sim in view beside the prose from `lg` up. It never grows taller than the
 * viewport: if the sim doesn't fit (a short laptop screen), the wrapper scrolls on its own, so
 * every control can still be reached instead of being stuck below the fold.
 */
export function StickySim({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:sticky lg:top-6 lg:-m-1 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:overscroll-contain lg:p-1">
      {children}
    </div>
  );
}
