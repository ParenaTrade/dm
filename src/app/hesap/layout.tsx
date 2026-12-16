import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getActiveSubscription } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { AccountSidebar } from "@/components/account-sidebar";

export const dynamic = "force-dynamic";

export const metadata = { title: "Hesabım — TikBox" };

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect("/giris?next=/hesap");
  const subscription = await getActiveSubscription(user.id);

  return (
    <main className="starfield min-h-screen">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6 lg:flex-row lg:gap-7 lg:py-8">
        <AccountSidebar
          name={user.name}
          email={user.email}
          planName={subscription?.planName ?? "Ücretsiz hesap"}
          endsAt={subscription?.endsAt ? subscription.endsAt.toISOString() : null}
        />
        <div className="min-w-0 flex-1">
          {children}
        </div>
      </div>
    </main>
  );
}
