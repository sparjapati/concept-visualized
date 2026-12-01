import { cn } from "@/lib/utils";

/**
 * A subheading inside a concept-page `Section`: an h3, or an h4 under a `level={3}` Section.
 * `className` adjusts spacing (e.g. extra top padding after a table).
 */
export function SubHeading({
  children,
  className,
  level = 3,
}: {
  children: React.ReactNode;
  className?: string;
  level?: 3 | 4;
}) {
  const Heading = level === 4 ? "h4" : "h3";
  return <Heading className={cn("pt-2 text-lg font-semibold", className)}>{children}</Heading>;
}
