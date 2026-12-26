import "server-only";

async function call(path: string, init?: RequestInit) {
  const { VERCEL_TOKEN, VERCEL_TEAM_ID } = process.env;
  if (!VERCEL_TOKEN || !process.env.VERCEL_PROJECT_ID) throw new Error("Vercel ayarları eksik");
  const url = new URL(`https://api.vercel.com${path}`);
  if (VERCEL_TEAM_ID) url.searchParams.set("teamId", VERCEL_TEAM_ID);
  const r = await fetch(url, { ...init, cache: "no-store", headers: { authorization: `Bearer ${VERCEL_TOKEN}`, "content-type": "application/json" } });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}
export const addDomain = (name: string, redirect?: string) =>
  call(`/v10/projects/${process.env.VERCEL_PROJECT_ID}/domains`, { method: "POST", body: JSON.stringify(redirect ? { name, redirect } : { name }) });

/** İşletmenin Natro'da gireceği kayıtlar */
export async function dnsRecords(domain: string) {
  const [cfg, pd] = await Promise.all([
    call(`/v6/domains/${domain}/config?projectIdOrName=${process.env.VERCEL_PROJECT_ID}`),
    call(`/v9/projects/${process.env.VERCEL_PROJECT_ID}/domains/${domain}`),
  ]);
  const first = (l?: { rank: number; value: string | string[] }[]) => [l?.find((x) => x.rank === 1)?.value ?? []].flat()[0];
  const records: string[] = [];
  const a = first(cfg.data.recommendedIPv4), c = first(cfg.data.recommendedCNAME);
  if (a) records.push(`A  @  ${a}`);
  if (c) records.push(`CNAME  www  ${c}`);
  for (const v of pd.data.verification ?? []) records.push(`${v.type}  ${v.domain}  ${v.value}`);
  return { ready: cfg.ok && cfg.data.misconfigured === false && pd.data.verified === true, records };
}
