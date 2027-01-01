# FAZ 1 — order-submit.ts entegrasyon yaması (minimal)

Mevcut `lib/order-submit.ts` dosyasına **tek bir non-blocking çağrı** eklenir.
Sipariş kaydı ve yanıt akışı değişmez; otomasyon tablosu yoksa veya hata olursa sessizce atlanır.

## Değişiklik yeri

Başarılı sipariş kaydından sonra, mevcut `trackEvent` ve `logAudit` çağrılarının yanına:

```ts
// ... mevcut kod ...
    await trackEvent("order_created", {
      businessId,
      userId: user.id,
      meta: { source, totalCents, deliveryType, discountCents: totals.discountCents, kdvCents: totals.kdvCents, ...(zoneUnverified ? { zoneUnverified: true } : {}) },
    });
    await logAudit(user.email, user.role, source === "VOICE" ? "ORDER_CREATED_VOICE" : "ORDER_CREATED_WEB", "orders", String(row.id), {
      totalCents,
      items: clean.length,
      deliveryType,
      matrahAmount: taxPayload.amounts.subtotal_amount,
      taxAmount: taxPayload.amounts.tax_amount,
      totalAmount: taxPayload.amounts.total_amount,
    });

    // --- FAZ 1: Automation event (non-blocking) ---
    void import("@/lib/automation")
      .then((m) =>
        m.onOrderCreated({
          orderId: String(row.id),
          businessId,
          source,
          totalCents,
          customerId: user.id,
        })
      )
      .catch(() => {});
    // --- /FAZ 1 ---

    return NextResponse.json({
      ok: true,
      orderId: String(row.id),
      // ...
```

## Neden void + dynamic import?

- Sipariş yanıtını geciktirmez.
- Migration henüz uygulanmamışsa veya `SUPABASE_SERVICE_ROLE_KEY` yoksa hata yutulur.
- Mevcut unit/selftest’ler etkilenmez.

## Uygulama sırası

1. Migration `20270102000001_automation_core.sql` yönetici onayı ile çalıştırılsın.
2. `lib/automation/**` dosyaları projeye kopyalansın.
3. Bu yama `order-submit.ts` içine uygulansın.
4. `AUTOMATION_WORKER_SECRET` env eklensin (worker için).
5. Worker ayrı process olarak başlatılsın (opsiyonel smoke test).

**Geri alma:** Yalnızca eklenen `void import...` bloğunu silin. Migration DOWN bölümü tabloları kaldırır.
