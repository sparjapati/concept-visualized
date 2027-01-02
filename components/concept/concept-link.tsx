import Link from "@/components/navigation-link";
import { PUBLISHED } from "@/lib/concepts";

/**
 * A link to another concept page that is only a link once that page is published. Until then it
 * renders the same text, unlinked, with a "coming soon" hint, so a series can link ahead to pages
 * that are still being written without ever shipping a dead link (tests/build-output.test.ts).
 */
export function ConceptLink({
  slug,
  className,
  children,
}: {
  slug: string;
  className?: string;
  children: React.ReactNode;
}) {
  if (PUBLISHED.has(slug)) {
    return (
      <Link href={`/concepts/${slug}/`} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <span title="Page coming soon" className="text-muted-foreground">
      {children} <span className="text-xs">(coming soon)</span>
    </span>
  );
}
