import { Suspense } from "react";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Şifreni sıfırla — TikBox" };

export default function ResetPage() {
  return (
    <main className="starfield flex min-h-[70vh] items-center justify-center px-4 py-12">
      <Suspense>
        <ResetForm />
      </Suspense>
    </main>
  );
}
