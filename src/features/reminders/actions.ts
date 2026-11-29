"use server";

import { z } from "zod";
import { withTenant } from "@/server/db";
import { getStaffContext } from "@/server/session";
import { ForbiddenError, markSentManual } from "./service";

/** Staff opened the wa.me link: record the reminder as sent (manual). */
export async function markSentManualAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return { ok: false as const, error: "signed_out" as const };
  const actor = {
    clinicId: ctx.clinic.id,
    userId: ctx.user.id,
    memberId: ctx.member.id,
    role: ctx.member.role,
  };
  try {
    return await withTenant(ctx.clinic.id, (tx) => markSentManual(tx, actor, parsed.data));
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false as const, error: "forbidden" as const };
    console.error("reminder action failed:", error instanceof Error ? error.name : "unknown");
    return { ok: false as const, error: "unknown" as const };
  }
}
