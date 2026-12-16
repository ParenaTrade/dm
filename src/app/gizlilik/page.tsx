import { Clause, LegalPage } from "@/components/legal-page";

export const metadata = { title: "Gizlilik Politikası — TikMax" };

export default function Page() {
  return (
    <LegalPage title="Gizlilik Politikası">
      <Clause title="Topladığımız veriler">Ad soyad, e-posta, isteğe bağlı TikTok kullanıcı adı, sipariş ve ödeme durumu kayıtları. Kart bilgileri toplanmaz; ödeme sağlayıcısında işlenir.</Clause>
      <Clause title="Çerezler">Oturum çerezi (tikmax_session) yalnızca oturumu sürdürmek için kullanılır.</Clause>
      <Clause title="Paylaşım">Ödeme sağlayıcıları (PayTR, Stripe) ve e-posta sağlayıcısı ile hizmetin sunulması için gerekli ölçüde paylaşım yapılır. [Ayrıntılar buraya yazılacak.]</Clause>
    </LegalPage>
  );
}
