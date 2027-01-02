import { MobileConceptPrefetch } from "@/components/mobile-concept-prefetch";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { BackToTop } from "@/components/back-to-top";
import { BackToText } from "@/components/viz/back-to-text";
import { OfflineBanner } from "@/components/offline-banner";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OG_IMAGE } from "@/lib/metadata";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: "Interactive, hands-on visualisations of system design, Java, Spring Boot and general computing concepts.",
  appleWebApp: { title: "Concepts", capable: true, statusBarStyle: "default" },
  // Fallback preview for pages without their own (pageMetadata / conceptMetadata in lib/metadata.ts).
  openGraph: { type: "website", siteName: SITE_NAME, images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", images: [OG_IMAGE.url] },
};

/** Browser and installed-app chrome colour, matching the page background in each colour scheme. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TooltipProvider>
            <a
              href="#main-content"
              className="sr-only rounded-md bg-background px-3 py-2 text-sm font-medium shadow-md ring-1 ring-foreground/10 outline-none focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Skip to content
            </a>
            <SiteHeader />
            <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 scroll-mt-4 px-4 py-8 outline-none">
              {children}
            </main>
            <MobileConceptPrefetch />
            <RegisterServiceWorker />
            <BackToTop />
            <BackToText />
            <OfflineBanner />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
