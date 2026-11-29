import { permanentRedirect } from "next/navigation";

/** Promosyonlar sayfası kaldırıldı; eski bağlantılar ana sayfaya yönlenir. */
export default function Page() {
  permanentRedirect("/");
}
