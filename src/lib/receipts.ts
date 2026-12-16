import { getSupabaseAdmin, SUPABASE_SERVICE_KEY, SUPABASE_URL } from "@/lib/supabase";

const BUCKET = "receipts";

/** Dekontlar ÖZEL bir Supabase Storage kovasında tutulur; yalnızca service role ile erişilir. */
export function receiptsConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);
}

export async function uploadReceipt(path: string, bytes: Uint8Array, contentType: string): Promise<{ ok: boolean }> {
  const client = getSupabaseAdmin();
  if (!client || !receiptsConfigured()) return { ok: false };
  const { error } = await client.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: false });
  return { ok: !error };
}

/** Yönetici için kısa ömürlü (60 sn) imzalı adres. */
export async function signedReceiptUrl(path: string): Promise<string | null> {
  const client = getSupabaseAdmin();
  if (!client || !receiptsConfigured()) return null;
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, 60);
  return error ? null : data.signedUrl;
}
