import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Güvenlik başlıkları. CSP; PayTR iFrame'i (frame-src), Stripe yönlendirmesi ve Supabase Realtime için izin verir.
 * Next.js satır içi betik enjekte ettiğinden 'unsafe-inline' gerekir (nonce tabanlı CSP ileride eklenebilir).
 */
/** Oyun motoru (GAME_ENGINE_URL) /live/<token> sayfasında iframe ile gömülür. */
const engineOrigin = (() => {
  try {
    return process.env.GAME_ENGINE_URL ? new URL(process.env.GAME_ENGINE_URL).origin : "";
  } catch {
    return "";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://www.paytr.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.paytr.com https://api.stripe.com",
  `frame-src https://www.paytr.com https://js.stripe.com https://hooks.stripe.com${engineOrigin ? ` ${engineOrigin}` : ""}`,
  "form-action 'self' https://checkout.stripe.com https://www.paytr.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
    ];
  },
};

export default nextConfig;
