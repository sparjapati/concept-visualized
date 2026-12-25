/**
 * Keeps a page's main sim in view beside the prose from `lg` up. It never grows taller than the
 * viewport: if the sim doesn't fit (a short laptop screen), the wrapper scrolls on its own, so
 * every control can still be reached instead of being stuck below the fold. It sits below the sticky header
 * while that shows (--header-offset, set from <html data-header> in globals.css).
 */
export function StickySim({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:sticky lg:top-[calc(var(--header-offset)+1.5rem)] lg:-m-1 lg:max-h-[calc(100dvh-3rem-var(--header-offset))] lg:overflow-y-auto lg:overscroll-contain lg:p-1 lg:transition-[top,max-height] lg:duration-200 motion-reduce:transition-none">
      {children}
    </div>
  );
}
