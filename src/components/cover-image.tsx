"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";

/** Kapak görseli yüklenemezse (404 vb.) yedek içeriği (gradient + başlık) gösterir; kırık görsel hiç görünmez. */
export function CoverImage({
  src,
  alt,
  sizes,
  className = "",
  fallback,
}: {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <Image src={src} alt={alt} fill sizes={sizes} className={className} onError={() => setFailed(true)} />;
}
