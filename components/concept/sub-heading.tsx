import { cn } from "@/lib/utils";

/** An h3 inside a concept-page `Section`; `className` adjusts spacing (e.g. extra top padding after a table). */
export function SubHeading({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("pt-2 text-lg font-semibold", className)}>{children}</h3>;
}
