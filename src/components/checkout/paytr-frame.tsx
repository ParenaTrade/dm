"use client";

import Script from "next/script";

/** PayTR iFrame. Kart bilgisi yalnızca PayTR'nin güvenli sayfasında girilir. */
export function PaytrFrame({ token }: { token: string }) {
  return (
    <>
      <iframe
        id="paytriframe"
        src={`https://www.paytr.com/odeme/guvenli/${token}`}
        title="PayTR güvenli ödeme"
        frameBorder={0}
        scrolling="no"
        style={{ width: "100%", minHeight: 620 }}
      />
      <Script
        src="https://www.paytr.com/js/iframeResizer.min.js"
        strategy="afterInteractive"
        onLoad={() => {
          const w = window as unknown as { iFrameResize?: (o: object, s: string) => void };
          w.iFrameResize?.({}, "#paytriframe");
        }}
      />
    </>
  );
}
