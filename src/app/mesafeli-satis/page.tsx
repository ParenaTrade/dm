import { Clause, LegalPage } from "@/components/legal-page";

export const metadata = { title: "Mesafeli Satış Sözleşmesi — TikBox" };

export default function Page() {
  return (
    <LegalPage title="Mesafeli Satış Sözleşmesi">
      <Clause title="1. Taraflar">[Satıcı unvanı, adresi, vergi dairesi/numarası, iletişim bilgileri buraya yazılacak.] Alıcı, sitede hesap oluşturan ve sipariş veren kişidir.</Clause>
      <Clause title="2. Sözleşmenin konusu">Alıcının, sitede seçtiği dijital oyun lisansı / abonelik hizmetini elektronik ortamda satın almasına ilişkin hak ve yükümlülükler.</Clause>
      <Clause title="3. Hizmetin niteliği ve ifası">Hizmet, ödemenin doğrulanmasının ardından alıcının hesabına lisans tanımlanması suretiyle anında ifa edilen dijital içerik/hizmettir. Havale ve kripto ödemelerde ifa, ödemenin yönetici tarafından onaylanmasıyla başlar.</Clause>
      <Clause title="4. Cayma hakkı">[Dijital içeriğin ifasına başlanmasına ilişkin cayma hakkı istisnaları ve uygulanacak koşullar mevzuata uygun şekilde buraya yazılacak.]</Clause>
      <Clause title="5. Ödeme">Ödemeler kart (PayTR/Stripe), havale/EFT ve kripto ile yapılır. Kart bilgileri satıcı sunucularında işlenmez veya saklanmaz.</Clause>
      <Clause title="6. Uyuşmazlıklar">[Yetkili tüketici hakem heyeti / mahkeme bilgileri buraya yazılacak.]</Clause>
    </LegalPage>
  );
}
