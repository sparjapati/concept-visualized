import type { Metadata } from "next";
import { NotFoundBody } from "@/components/not-found/not-found-body";
import { CONCEPTS, PUBLISHED } from "@/lib/concepts";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** The static export writes this as out/404.html, which Cloudflare Pages serves for any unknown URL. */
export default function NotFound() {
  const pages = CONCEPTS.filter((c) => PUBLISHED.has(c.slug)).map(({ slug, title }) => ({ slug, title }));
  return <NotFoundBody pages={pages} />;
}
