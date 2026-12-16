import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { FloatingSupport } from "@/components/floating-support";
import { ChromeGate } from "@/components/chrome-gate";

export const metadata: Metadata = {
  title: "TikMax — TikTok Canlı Yayın Oyunları",
  description:
    "TikTok canlı yayınını izleyicilerinle oynanan Türkçe oyunlara çevir. 127+ oyun tek abonelikte, 2 dakikada kurulum, ek program gerekmez.",
  keywords: ["tiktok canlı yayın oyunları", "tiktok oyun", "tiktok yayıncı", "abonelik", "tikmax"],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <body className="min-h-screen bg-[#07060b] text-[#f6f3fb] antialiased">
        <ChromeGate><SiteHeader /></ChromeGate>
        {children}
        <ChromeGate>
          <SiteFooter />
          <FloatingSupport />
        </ChromeGate>
      </body>
    </html>
  );
}
