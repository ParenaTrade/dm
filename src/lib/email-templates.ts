import { formatPrice } from "@/lib/format";

const BRAND = "TikMax";
const COLOR = "#ff3d68";

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

function layout(title: string, bodyHtml: string, cta?: { label: string; url: string }): string {
  const button = cta
    ? `<p style="margin:24px 0"><a href="${esc(cta.url)}" style="background:${COLOR};color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;display:inline-block">${esc(cta.label)}</a></p>
       <p style="font-size:12px;color:#8b8799">Düğme çalışmazsa bu bağlantıyı tarayıcına yapıştır:<br><span style="word-break:break-all">${esc(cta.url)}</span></p>`
    : "";
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#0d0b14;font-family:Arial,Helvetica,sans-serif;color:#e8e6f0">
  <div style="max-width:520px;margin:0 auto;padding:28px 20px">
    <p style="font-size:20px;font-weight:800;color:${COLOR};margin:0 0 18px">${BRAND}</p>
    <div style="background:#16121f;border:1px solid #2a2438;border-radius:14px;padding:24px">
      <h1 style="font-size:18px;margin:0 0 12px;color:#fff">${esc(title)}</h1>
      ${bodyHtml}${button}
    </div>
    <p style="font-size:11px;color:#6d6a7c;margin-top:16px">Bu e-postayı sen istemediysen görmezden gelebilirsin.</p>
  </div></body></html>`;
}

export function verifyEmailTemplate(name: string, url: string) {
  return {
    subject: "E-postanı doğrula — TikMax",
    html: layout("E-postanı doğrula", `<p>Merhaba ${esc(name)},</p><p>Hesabını etkinleştirmek için e-posta adresini doğrula. Bağlantı 24 saat geçerlidir.</p>`, {
      label: "E-postamı doğrula",
      url,
    }),
    text: `Merhaba ${name},\n\nE-postanı doğrulamak için bağlantıyı aç (24 saat geçerli):\n${url}\n`,
  };
}

export function resetPasswordTemplate(name: string, url: string) {
  return {
    subject: "Şifre sıfırlama — TikMax",
    html: layout("Şifreni sıfırla", `<p>Merhaba ${esc(name)},</p><p>Şifreni sıfırlamak için bağlantıya tıkla. Bağlantı 1 saat geçerlidir ve yalnızca bir kez kullanılabilir.</p>`, {
      label: "Şifremi sıfırla",
      url,
    }),
    text: `Merhaba ${name},\n\nŞifreni sıfırlamak için bağlantıyı aç (1 saat geçerli, tek kullanımlık):\n${url}\n`,
  };
}

export function changeEmailTemplate(name: string, url: string) {
  return {
    subject: "Yeni e-posta adresini doğrula — TikMax",
    html: layout("Yeni e-postanı doğrula", `<p>Merhaba ${esc(name)},</p><p>Hesabının e-postasını bu adrese çevirmek için doğrulamayı tamamla.</p>`, {
      label: "Yeni e-postamı doğrula",
      url,
    }),
    text: `Merhaba ${name},\n\nHesap e-postanı bu adrese çevirmek için bağlantıyı aç:\n${url}\n`,
  };
}

export function paymentReceivedTemplate(name: string, planName: string, amountCents: number, currency: string, orderNo: string, url: string) {
  const amount = formatPrice(amountCents, currency);
  return {
    subject: `Ödemen alındı (${orderNo}) — TikMax`,
    html: layout("Ödemen alındı", `<p>Merhaba ${esc(name)},</p><p><b>${esc(planName)}</b> için ${esc(amount)} tutarındaki ödemen onaylandı. Sipariş no: <b>${esc(orderNo)}</b>.</p>`, {
      label: "Hesabıma git",
      url,
    }),
    text: `Merhaba ${name},\n\n${planName} için ${amount} tutarındaki ödemen onaylandı. Sipariş no: ${orderNo}\n${url}\n`,
  };
}

export function paymentRejectedTemplate(name: string, orderNo: string, note: string, url: string) {
  return {
    subject: `Ödeme bildirimin onaylanamadı (${orderNo}) — TikMax`,
    html: layout("Ödeme onaylanamadı", `<p>Merhaba ${esc(name)},</p><p><b>${esc(orderNo)}</b> numaralı siparişin için yaptığın ödeme bildirimi onaylanamadı.</p>${note ? `<p>Not: ${esc(note)}</p>` : ""}<p>Bir yanlışlık olduğunu düşünüyorsan destek ekibine yaz.</p>`, {
      label: "Siparişi gör",
      url,
    }),
    text: `Merhaba ${name},\n\n${orderNo} numaralı siparişin için ödeme bildirimin onaylanamadı.${note ? `\nNot: ${note}` : ""}\n${url}\n`,
  };
}

export function adminNoticeTemplate(subject: string, body: string) {
  return { subject: `[TikMax yönetici] ${subject}`, html: layout(subject, `<p>${esc(body)}</p>`), text: body };
}
