import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { SnowEffect } from "@/components/SnowEffect";
import { FallbackCoverProvider } from "@/components/FallbackCover";
import { getSiteMedia } from "@/lib/queries";

export const metadata: Metadata = {
  metadataBase: new URL("https://dampingvar.com"),
  title: {
    default: "DampingVar — Alışverişten Önce DampingVar'a Bak",
    template: "%s · DampingVar",
  },
  description:
    "DampingVar; yakınındaki işletmeleri, popüler işletme ve markaları ve avantajlı kampanyaları tek yerde keşfettiğin yerel işletme keşif platformudur. İşletmelerin dijital vitrinlerini ve kampanyalarını incele; sipariş ve ödeme işletmenin kendi web sitesi ile müşteri arasında gerçekleşir.",
  keywords: [
    "kampanya", "indirim", "yakınımdaki işletmeler", "yerel işletme", "dijital vitrin",
    "QR kampanya", "işletme keşfi", "DampingVar",
  ],
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "DampingVar",
    title: "DampingVar — Alışverişten Önce DampingVar'a Bak",
    description:
      "Yakınındaki işletmeleri, popüler işletme ve markaları ve avantajlı kampanyaları tek yerde keşfet.",
  },
  twitter: { card: "summary_large_image", title: "DampingVar", description: "Alışverişten Önce DampingVar'a Bak." },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const media = await getSiteMedia();
  return (
    <html lang="tr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,700;12..96,800&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <FallbackCoverProvider url={media["home.cover.fallback"]?.url}>{children}</FallbackCoverProvider>
        <SnowEffect />
      </body>
    </html>
  );
}
