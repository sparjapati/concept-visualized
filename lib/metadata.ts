import type { Metadata } from "next";
import { getConcept } from "@/lib/concepts";
import { SITE_NAME } from "@/lib/site";

export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: `${SITE_NAME}: interactive concept simulations` };

export function pageMetadata({ title, description, path, image = OG_IMAGE, type = "website" }: { title?: string; description: string; path: string; image?: typeof OG_IMAGE; type?: "website" | "article" }): Metadata {
  const shareTitle = title ?? SITE_NAME;
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: { type, siteName: SITE_NAME, title: shareTitle, description, url: path, images: [image] },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [image.url] },
  };
}

export function conceptMetadata(slug: string): Metadata {
  const concept = getConcept(slug);
  const image = { ...OG_IMAGE, url: `/previews/${slug}.png`, alt: concept.title };
  return pageMetadata({ image, title: concept.title, description: concept.tagline, path: `/concepts/${slug}/`, type: "article" });
}
