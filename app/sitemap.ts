import type { MetadataRoute } from "next";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

/** Every page worth indexing: home, roadmap and each published concept (out/sitemap.xml). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, priority: 1 },
    { url: `${SITE_URL}/roadmap/`, priority: 0.8 },
    ...CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map((c) => ({ url: `${SITE_URL}/concepts/${c.slug}/`, priority: 0.7 })),
  ];
}
