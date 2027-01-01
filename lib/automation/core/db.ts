/**
 * FAZ 1 — Automation DB erişimi.
 * Yalnızca service role kullanır (event emit + job claim).
 * Mevcut RLS kullanıcı yazımını engeller; sunucu/worker service_role ile yazar.
 */
import "server-only";
import { serviceDb } from "@/lib/serviceDb";

export function automationDb() {
  return serviceDb();
}
