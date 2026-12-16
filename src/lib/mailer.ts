import nodemailer from "nodemailer";

export type MailInput = { to: string; subject: string; html: string; text: string };
export type MailResult = { ok: boolean; error?: string };

/**
 * Sağlayıcıdan bağımsız e-posta gönderimi.
 *  1) RESEND_API_KEY + EMAIL_FROM  → Resend
 *  2) SMTP_HOST (+PORT/USER/PASS)  → SMTP (nodemailer)
 *  Hiçbiri yoksa: geliştirmede konsola yazılır, üretimde açık hata döner.
 */
export async function sendMail(input: MailInput): Promise<MailResult> {
  const from = process.env.EMAIL_FROM;

  if (process.env.RESEND_API_KEY) {
    if (!from) return { ok: false, error: "EMAIL_FROM tanımlı değil" };
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html, text: input.text }),
      });
      if (!res.ok) return { ok: false, error: `Resend ${res.status}` };
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Resend hatası" };
    }
  }

  if (process.env.SMTP_HOST) {
    if (!from) return { ok: false, error: "EMAIL_FROM tanımlı değil" };
    try {
      const port = Number(process.env.SMTP_PORT ?? 587);
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
      });
      await transport.sendMail({ from, to: input.to, subject: input.subject, html: input.html, text: input.text });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "SMTP hatası" };
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`\n[E-POSTA - geliştirme] Kime: ${input.to}\nKonu: ${input.subject}\n${input.text}\n`);
    return { ok: true };
  }
  return { ok: false, error: "E-posta sağlayıcısı yapılandırılmamış (RESEND_API_KEY veya SMTP_HOST)" };
}

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST || process.env.NODE_ENV !== "production");
}
