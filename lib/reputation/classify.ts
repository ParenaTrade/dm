/**
 * FAZ 6 — Deterministik yorum sınıflandırma (LLM zorunlu değil).
 * Verilmemiş söz / iade garantisi üretilmez.
 */
import type { ClassificationResult, Priority, ReviewLabel, Sentiment } from "@/lib/reputation/types";

const NEG = [
  "kötü", "berbat", "rezalet", "şikayet", "şikâyet", "iğrenç", "soğuk", "geç", "gelmedi",
  "yanlış", "eksik", "kaba", "saygısız", "param", "iade", "dolandır", "asla", "bir daha yok",
  "hayal kırıklığı", "berbat", "pis", "bayat", "soğuk geldi",
];
const POS = [
  "güzel", "harika", "mükemmel", "teşekkür", "süper", "lezzetli", "hızlı", "temiz",
  "güler yüz", "tavsiye", "memnun", "çok iyi", "efsane", "favori",
];
const LABEL_RULES: Array<{ label: ReviewLabel; keys: string[] }> = [
  { label: "delivery_problem", keys: ["teslimat", "kurye", "geç geldi", "gelmedi", "adres", "paket"] },
  { label: "product_quality", keys: ["lezzet", "kalite", "bayat", "soğuk", "eksik", "yanlış ürün", "taze"] },
  { label: "staff_behavior", keys: ["personel", "kasiyer", "garson", "kaba", "saygısız", "ilgisiz"] },
  { label: "price", keys: ["fiyat", "pahalı", "ucuz", "ücret", "hesap"] },
  { label: "communication", keys: ["telefon", "ulaş", "cevap", "yazdım", "dönüş"] },
  { label: "complaint", keys: ["şikayet", "şikâyet", "şikayetçiyim", "mağdur"] },
  { label: "suggestion", keys: ["öner", "keşke", "olsa iyi", "tavsiye ederim ki"] },
  { label: "praise", keys: ["teşekkür", "harika", "mükemmel", "tavsiye ederim"] },
];

function fold(s: string): string {
  return s.toLocaleLowerCase("tr-TR");
}

export function classifyReview(input: {
  comment?: string | null;
  rating?: number | null;
}): ClassificationResult {
  const text = fold(String(input.comment ?? ""));
  const rating = input.rating ?? null;
  const rationale: string[] = [];

  let sentiment: Sentiment = "neutral";
  const negHits = NEG.filter((k) => text.includes(k));
  const posHits = POS.filter((k) => text.includes(k));

  if (rating != null && rating <= 2) {
    sentiment = "negative";
    rationale.push(`Düşük puan: ${rating}/5`);
  } else if (rating != null && rating >= 4) {
    sentiment = "positive";
    rationale.push(`Yüksek puan: ${rating}/5`);
  }

  if (negHits.length > posHits.length) {
    sentiment = "negative";
    rationale.push(`Negatif ifadeler: ${negHits.slice(0, 5).join(", ")}`);
  } else if (posHits.length > negHits.length) {
    if (sentiment !== "negative") sentiment = "positive";
    rationale.push(`Olumlu ifadeler: ${posHits.slice(0, 5).join(", ")}`);
  }

  const labels: ReviewLabel[] = [];
  for (const rule of LABEL_RULES) {
    if (rule.keys.some((k) => text.includes(fold(k)))) labels.push(rule.label);
  }
  if (labels.length === 0) labels.push(sentiment === "positive" ? "praise" : "other");

  let priority: Priority = "normal";
  if (sentiment === "negative") {
    priority = rating != null && rating === 1 ? "critical" : "high";
    if (labels.includes("delivery_problem") || labels.includes("staff_behavior")) {
      priority = priority === "critical" ? "critical" : "high";
    }
  } else if (sentiment === "positive") {
    priority = "low";
  }

  const confidence: ClassificationResult["confidence"] =
    text.length < 8 && rating == null ? "low" : negHits.length + posHits.length > 0 || rating != null ? "medium" : "low";

  return { sentiment, labels, priority, rationale, confidence };
}

/**
 * Yanıt taslağı — verilmemiş söz yok (iade/ücretsiz vaat yok).
 */
export function draftReply(input: {
  authorName?: string | null;
  sentiment: Sentiment;
  labels: ReviewLabel[];
  comment?: string | null;
}): string {
  const name = input.authorName?.trim() || "Değerli müşterimiz";
  const base =
    "Değerli müşterimiz, öneri, şikâyet ve beğeni yorumlarınız bizim için çok değerli. İşimizi ve müşterilerimizi önemsiyoruz. Müşteri temsilcimiz en kısa sürede tarafınıza dönüş yapacaktır.";

  if (input.sentiment === "positive") {
    return `${name}, geri bildiriminiz için teşekkür ederiz. Memnuniyetiniz bizi mutlu etti. Sizi yeniden ağırlamayı umuyoruz.`;
  }

  if (input.sentiment === "negative") {
    const focus = input.labels.includes("delivery_problem")
      ? "Teslimat deneyiminizle ilgili notunuzu aldık."
      : input.labels.includes("product_quality")
        ? "Ürün/hizmet deneyiminizle ilgili notunuzu aldık."
        : input.labels.includes("staff_behavior")
          ? "Personel iletişimiyle ilgili notunuzu aldık."
          : "Yaşadığınız olumsuz deneyim için üzgünüz; geri bildiriminizi kayıt altına aldık.";

    // Bilinçli: iade, ücretsiz ürün, kesin süre vaadi YOK
    return `${name}, ${focus} ${base} Bu yanıt yönetici onayından sonra iletilecektir; tarafınıza verilmemiş bir taahhütte bulunulmamıştır.`;
  }

  return `${name}, geri bildiriminiz için teşekkür ederiz. ${base}`;
}
