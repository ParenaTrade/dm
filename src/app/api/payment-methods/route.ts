import { getPlan } from "@/lib/account";
import { jsonError } from "@/lib/http";
import { listAvailableMethods } from "@/lib/payments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("plan") ?? "";
  const plan = await getPlan(slug);
  if (!plan) return jsonError("Plan bulunamadı", 404);
  return Response.json({ ok: true, methods: await listAvailableMethods(plan) });
}
