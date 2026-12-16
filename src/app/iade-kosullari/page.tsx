import { Clause, LegalPage } from "@/components/legal-page";

export const metadata = { title: "İade ve İptal Koşulları — TikMax" };

export default function Page() {
  return (
    <LegalPage title="İade ve İptal Koşulları">
      <Clause title="Abonelik iptali">Abonelik iptali, bir sonraki dönemde yenilememe anlamına gelir. Erişim, ödenen dönemin sonuna kadar devam eder.</Clause>
      <Clause title="İade">[İade koşulları, süreleri ve başvuru yöntemi buraya yazılacak. Sitede yer alan memnuniyet taahhüdü ile uyumlu olmalıdır.]</Clause>
      <Clause title="Havale / kripto iadeleri">[Banka/ağ komisyonları ve iade yöntemi buraya yazılacak.]</Clause>
    </LegalPage>
  );
}
