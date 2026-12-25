import { CONCEPTS, PUBLISHED } from "@/lib/concepts";

export const dynamic = "force-static";

/** slug → title of every published concept, for the service worker's offline page (public/sw.js). */
export function GET() {
  return Response.json(Object.fromEntries(CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map((c) => [c.slug, c.title])));
}
