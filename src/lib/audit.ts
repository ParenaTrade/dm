import { db } from "@/db";
import { auditLogs } from "@/db/schema";

export async function audit(input: {
  actorId?: string | null;
  action: string;
  entity?: string;
  entityId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string | null;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: input.actorId ?? null,
      action: input.action,
      entity: input.entity ?? "",
      entityId: input.entityId ?? null,
      meta: input.meta ?? {},
      ip: input.ip ?? null,
    });
  } catch (error) {
    // Denetim kaydı yazılamaması ana işlemi bozmamalı, ama sessiz kalmamalı.
    console.error("audit yazılamadı:", error);
  }
}
