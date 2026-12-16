import { jsonError } from "@/lib/http";
import { getFeedSnapshot, refreshViewersIfDue } from "@/lib/viewer-feed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await refreshViewersIfDue();
    const snapshot = await getFeedSnapshot();
    return Response.json({ ok: true, ...snapshot }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[api/streamers]", error);
    return jsonError("Canlı veri alınamadı", 503);
  }
}
