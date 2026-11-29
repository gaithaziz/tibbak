"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { applyPack } from "./apply";

export async function applyPackAction(key: unknown) {
  const parsed = z.string().min(1).max(40).safeParse(key);
  if (!parsed.success) return { ok: false as const, error: "unknown_pack" as const };
  return runStaff("packs", (a) => withTenant(a.clinicId, (tx) => applyPack(tx, a, parsed.data)));
}
