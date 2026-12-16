import { Suspense } from "react";
import { VerifyClient } from "./verify-client";

export const metadata = { title: "E-posta doğrulama — TikMax" };

export default function VerifyPage() {
  return (
    <main className="starfield flex min-h-[70vh] items-center justify-center px-4 py-12">
      <Suspense>
        <VerifyClient />
      </Suspense>
    </main>
  );
}
