"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** /live/<token> yayın sayfasında menü, altbilgi ve destek balonlarını gizler. */
export function ChromeGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname?.startsWith("/live/") ? null : <>{children}</>;
}
