import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Şifremi unuttum — TikMax" };

export default function ForgotPage() {
  return (
    <main className="starfield flex min-h-[70vh] items-center justify-center px-4 py-12">
      <ForgotForm />
    </main>
  );
}
