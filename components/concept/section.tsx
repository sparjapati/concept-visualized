import { cn } from "@/lib/utils";

/** An anchor-linkable h2 section of a concept page; `id` is the URL fragment. */
export function Section({
  id,
  title,
  children,
  className,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("scroll-mt-20 space-y-4", className)}>
      <h2 id={headingId} className="group text-2xl font-semibold tracking-tight text-balance">
        <a href={`#${id}`} className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {title}
          <span
            aria-hidden
            className="ml-2 font-normal text-muted-foreground/0 transition-colors group-hover:text-muted-foreground group-focus-within:text-muted-foreground"
          >
            #
          </span>
        </a>
      </h2>
      <div className="space-y-4 leading-7 text-foreground/90 [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_code]:font-mono [&_:not(pre)>code]:text-[0.875em]">
        {children}
      </div>
    </section>
  );
}
