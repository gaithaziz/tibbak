"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { workingHoursSchema, normalizeHours } from "@/features/settings/hours";
import { addBlock, addRoom, removeBlock, saveMemberHours, setRoomActive } from "./service";

const iso = z.iso.datetime();

const blockInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("once"),
    practitionerId: z.uuid().nullable(),
    reason: z.string().min(1).max(120),
    startsAt: iso,
    endsAt: iso,
  }),
  z.object({
    kind: z.literal("weekly"),
    practitionerId: z.uuid().nullable(),
    reason: z.string().min(1).max(120),
    weekday: z.string().max(3),
    fromMin: z.number().int().min(0).max(1439),
    toMin: z.number().int().min(1).max(1440),
    activeFrom: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    activeUntil: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
  }),
]);

export async function addBlockAction(raw: unknown) {
  const p = blockInput.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("calendar", (a) =>
    withTenant(a.clinicId, (tx) =>
      addBlock(
        tx,
        a,
        p.data.kind === "once"
          ? { ...p.data, startsAt: new Date(p.data.startsAt), endsAt: new Date(p.data.endsAt) }
          : p.data,
      ),
    ),
  );
}

export async function removeBlockAction(id: unknown) {
  const p = z.uuid().safeParse(id);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("calendar", (a) => withTenant(a.clinicId, (tx) => removeBlock(tx, a, p.data)));
}

export async function addRoomAction(name: unknown) {
  const p = z.string().min(1).max(60).safeParse(name);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("calendar", (a) => withTenant(a.clinicId, (tx) => addRoom(tx, a, p.data)));
}

export async function setRoomActiveAction(raw: unknown) {
  const p = z.object({ id: z.uuid(), active: z.boolean() }).safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("calendar", (a) =>
    withTenant(a.clinicId, (tx) => setRoomActive(tx, a, p.data.id, p.data.active)),
  );
}

/** `hours: null` = follow the branch's hours again. */
export async function saveMemberHoursAction(raw: unknown) {
  const p = z.object({ memberId: z.uuid(), hours: z.unknown().nullable() }).safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  let hours = null;
  if (p.data.hours !== null) {
    const parsed = workingHoursSchema.safeParse(p.data.hours);
    if (!parsed.success) return { ok: false as const, error: "invalid" as const };
    hours = normalizeHours(parsed.data as Record<string, [string, string][]>);
  }
  return runStaff("calendar", (a) =>
    withTenant(a.clinicId, async (tx) => {
      const r = await saveMemberHours(tx, a, p.data.memberId, hours);
      return r.ok ? r : { ok: false as const, error: "not_found" as const };
    }),
  );
}
