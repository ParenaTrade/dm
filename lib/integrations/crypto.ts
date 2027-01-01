/**
 * FAZ 3 — Token şifreleme (AES-256-GCM).
 * Mevcut lib/llm.ts kalıbı ile uyumlu.
 * Sır: INTEGRATION_TOKEN_SECRET (yoksa LLM_KEY_SECRET yedek).
 */
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function secretKey(): Buffer {
  const s =
    process.env.INTEGRATION_TOKEN_SECRET?.trim() ||
    process.env.LLM_KEY_SECRET?.trim() ||
    "";
  if (s.length < 16) {
    throw new Error(
      "INTEGRATION_TOKEN_SECRET veya LLM_KEY_SECRET tanımlı değil (en az 16 karakter)."
    );
  }
  return createHash("sha256").update(s).digest();
}

export function integrationSecretConfigured(): boolean {
  const s =
    process.env.INTEGRATION_TOKEN_SECRET?.trim() ||
    process.env.LLM_KEY_SECRET?.trim() ||
    "";
  return s.length >= 16;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secretKey(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`;
}

export function decryptSecret(blob: string): string {
  const [v, iv, tag, enc] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("Token biçimi geçersiz");
  const d = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}
