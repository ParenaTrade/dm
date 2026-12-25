import "server-only";

/** E-posta: Resend. WhatsApp: Cloud API, Meta onaylı ve tek değişkenli şablon gerekir. */
export async function send(to: { email?: string | null; phone?: string | null }, text: string) {
  const e = process.env;
  if (to.email && e.RESEND_API_KEY && e.MAIL_FROM) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { authorization: `Bearer ${e.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: e.MAIL_FROM, to: to.email, subject: "DampingVar", text }),
    });
    return r.ok;
  }
  if (to.phone && e.WHATSAPP_TOKEN && e.WHATSAPP_PHONE_ID && e.WHATSAPP_TEMPLATE) {
    const phone = to.phone.replace(/^0/, "90");
    const r = await fetch(`https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_ID}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${e.WHATSAPP_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "template", template: {
        name: e.WHATSAPP_TEMPLATE, language: { code: "tr" },
        components: [{ type: "body", parameters: [{ type: "text", text: text.replace(/\s+/g, " ") }] }] } }),
    });
    return r.ok;
  }
  return false;
}
