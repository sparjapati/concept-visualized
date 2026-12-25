/**
 * Page metadata for search engines and link previews: canonical URL, Open Graph and Twitter card, all sharing
 * one site-wide preview image (public/og.png, 1200×630). URLs are relative; the root layout's metadataBase
 * (SITE_URL) makes them absolute.
 */
import type { Metadata } from "next";
import { getConcept } from "@/lib/concepts";
import { SITE_NAME } from "@/lib/site";

export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: `${SITE_NAME}: interactive concept simulations` };

export function pageMetadata({ title, description, path, type = "website" }: { title?: string; description: string; path: string; type?: "website" | "article" }): Metadata {
  const shareTitle = title ?? SITE_NAME;
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: { type, siteName: SITE_NAME, title: shareTitle, description, url: path, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [OG_IMAGE.url] },
  };
}

export function conceptMetadata(slug: string): Metadata {
  const concept = getConcept(slug);
  return pageMetadata({ title: concept.title, description: concept.tagline, path: `/concepts/${slug}/`, type: "article" });
}
