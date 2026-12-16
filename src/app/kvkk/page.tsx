import { Clause, LegalPage } from "@/components/legal-page";

export const metadata = { title: "KVKK Aydınlatma Metni — TikBox" };

export default function Page() {
  return (
    <LegalPage title="KVKK Aydınlatma Metni">
      <Clause title="Veri sorumlusu">[Veri sorumlusunun unvanı, adresi ve iletişim bilgileri buraya yazılacak.]</Clause>
      <Clause title="İşleme amaçları ve hukuki sebepler">[Sözleşmenin ifası, yasal yükümlülükler, meşru menfaat vb. amaçlar buraya yazılacak.]</Clause>
      <Clause title="Haklarınız">[6698 sayılı Kanun&apos;un 11. maddesindeki haklar ve başvuru yöntemi buraya yazılacak.]</Clause>
    </LegalPage>
  );
}
