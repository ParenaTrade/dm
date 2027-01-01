/**
 * FAZ 3 — Meta OAuth callback.
 */
import { NextResponse } from "next/server";
import { handleMetaCallback } from "@/lib/integrations";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const err = url.searchParams.get("error");

  const fallback = "/panel?s=integrations";

  if (err) {
    return NextResponse.redirect(
      new URL(`${fallback}&integration_error=${encodeURIComponent(err)}`, url.origin)
    );
  }
  if (!code || !state) {
    return NextResponse.redirect(
      new URL(`${fallback}&integration_error=missing_code`, url.origin)
    );
  }

  const result = await handleMetaCallback({ code, state, req });
  const path = result.redirectPath ?? fallback;
  if (!result.ok) {
    return NextResponse.redirect(
      new URL(
        `${path}&integration_error=${encodeURIComponent(result.error ?? "meta_oauth_failed")}`,
        url.origin
      )
    );
  }
  return NextResponse.redirect(
    new URL(`${path}&integration=meta&integration_status=connected`, url.origin)
  );
}
