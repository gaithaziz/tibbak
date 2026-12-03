import { and, asc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { audit } from "@/server/audit";
import { mainBranch } from "@/server/branch";
import type { Tx } from "@/server/db";
import { calendarBlocks, members, rooms } from "@/server/db/schema";
import { can, grantOf } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { isDateKey } from "@/lib/tz";
import { compactHours, WEEKDAYS, type WorkingHours } from "@/features/settings/hours";
import { expandBlocks, type BlockRule, type BlockedInterval } from "./blocks";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

function assertOwner(a: Actor) {
  if (!can(asMember(a), "settings.manage", { mode: "write" })) throw new ForbiddenError();
}

/** Anyone who sees the calendar sees blocks and rooms. */
function viewScope(a: Actor): "all" | "own" {
  const g = grantOf(asMember(a), "appointments.view_book");
  if (!g) throw new ForbiddenError();
  return g.level === "own" ? "own" : "all";
}

const toRule = (r: typeof calendarBlocks.$inferSelect): BlockRule => ({
  id: r.id,
  practitionerId: r.practitionerId,
  kind: r.kind,
  reason: r.reason,
  startsAt: r.startsAt,
  endsAt: r.endsAt,
  weekday: r.weekday,
  fromMin: r.fromMin,
  toMin: r.toMin,
  activeFrom: r.activeFrom,
  activeUntil: r.activeUntil,
});

/** Block rules the viewer may see: everything, or (own scope) the clinic's and their own. */
export async function loadBlockRules(tx: Tx, a: Actor): Promise<BlockRule[]> {
  const scope = viewScope(a);
  const rows = await tx
    .select()
    .from(calendarBlocks)
    .where(
      and(
        isNull(calendarBlocks.deletedAt),
        scope === "own"
          ? or(isNull(calendarBlocks.practitionerId), eq(calendarBlocks.practitionerId, a.memberId))
          : undefined,
        // Past one-off blocks never matter again.
        or(eq(calendarBlocks.kind, "weekly"), gt(calendarBlocks.endsAt, new Date(Date.now() - 86_400_000))),
      ),
    )
    .orderBy(asc(calendarBlocks.createdAt));
  return rows.map(toRule);
}

/** Concrete blocked intervals touching [from, to). */
export async function blockedIntervals(tx: Tx, a: Actor, from: Date, to: Date): Promise<BlockedInterval[]> {
  return expandBlocks(await loadBlockRules(tx, a), from, to);
}

/** For services that already checked permissions themselves (booking, slot finder). */
export async function blockedIntervalsUnchecked(tx: Tx, from: Date, to: Date): Promise<BlockedInterval[]> {
  const rows = await tx.select().from(calendarBlocks).where(isNull(calendarBlocks.deletedAt));
  return expandBlocks(rows.map(toRule), from, to);
}

export type BlockInput =
  | { kind: "once"; practitionerId: string | null; reason: string; startsAt: Date; endsAt: Date }
  | {
      kind: "weekly";
      practitionerId: string | null;
      reason: string;
      weekday: string;
      fromMin: number;
      toMin: number;
      activeFrom: string | null;
      activeUntil: string | null;
    };
export type BlockResult =
  { ok: true; id: string } | { ok: false; error: "invalid" | "practitioner_not_found" | "no_branch" };

/** Owner: block time for the whole clinic or one practitioner (a holiday is a clinic-wide block). */
export async function addBlock(tx: Tx, a: Actor, input: BlockInput): Promise<BlockResult> {
  assertOwner(a);
  const reason = input.reason.trim().slice(0, 120);
  if (!reason) return { ok: false, error: "invalid" };
  if (input.kind === "once") {
    if (!(input.endsAt > input.startsAt)) return { ok: false, error: "invalid" };
  } else {
    if (
      !(WEEKDAYS as readonly string[]).includes(input.weekday) ||
      !Number.isInteger(input.fromMin) ||
      !Number.isInteger(input.toMin) ||
      input.fromMin < 0 ||
      input.toMin > 1440 ||
      input.toMin <= input.fromMin ||
      (input.activeFrom !== null && !isDateKey(input.activeFrom)) ||
      (input.activeUntil !== null && !isDateKey(input.activeUntil)) ||
      (input.activeFrom !== null && input.activeUntil !== null && input.activeUntil < input.activeFrom)
    )
      return { ok: false, error: "invalid" };
  }
  if (input.practitionerId) {
    const [m] = await tx
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, input.practitionerId), eq(members.isPractitioner, true)));
    if (!m) return { ok: false, error: "practitioner_not_found" };
  }
  const branch = await mainBranch(tx);
  if (!branch) return { ok: false, error: "no_branch" };
  const [row] = await tx
    .insert(calendarBlocks)
    .values({
      clinicId: a.clinicId,
      branchId: branch.id,
      practitionerId: input.practitionerId,
      kind: input.kind,
      reason,
      createdBy: a.memberId,
      ...(input.kind === "once"
        ? { startsAt: input.startsAt, endsAt: input.endsAt }
        : {
            weekday: input.weekday,
            fromMin: input.fromMin,
            toMin: input.toMin,
            activeFrom: input.activeFrom,
            activeUntil: input.activeUntil,
          }),
    })
    .returning({ id: calendarBlocks.id });
  await audit(tx, {
    ...base(a),
    action: "calendar_block.create",
    entity: "calendar_block",
    entityId: row.id,
  });
  return { ok: true, id: row.id };
}

export async function removeBlock(tx: Tx, a: Actor, id: string): Promise<{ ok: boolean }> {
  assertOwner(a);
  const rows = await tx
    .update(calendarBlocks)
    .set({ deletedAt: new Date() })
    .where(and(eq(calendarBlocks.id, id), isNull(calendarBlocks.deletedAt)))
    .returning({ id: calendarBlocks.id });
  if (rows.length === 0) return { ok: false };
  await audit(tx, { ...base(a), action: "calendar_block.remove", entity: "calendar_block", entityId: id });
  return { ok: true };
}

// ───────────────────────── rooms ─────────────────────────

export type RoomRow = { id: string; name: string; active: boolean };

export async function listRooms(tx: Tx, a: Actor, includeInactive = false): Promise<RoomRow[]> {
  viewScope(a);
  // Rooms belong to a branch: the one in use (phase 6).
  const branchId = (await mainBranch(tx))?.id ?? null;
  const rows = await tx
    .select({ id: rooms.id, name: rooms.name, active: rooms.active })
    .from(rooms)
    .where(
      and(
        branchId ? eq(rooms.branchId, branchId) : undefined,
        includeInactive ? undefined : eq(rooms.active, true),
      ),
    )
    .orderBy(asc(rooms.createdAt));
  return rows;
}

export async function addRoom(
  tx: Tx,
  a: Actor,
  nameRaw: string,
): Promise<{ ok: true; id: string } | { ok: false; error: "invalid" | "no_branch" }> {
  assertOwner(a);
  const name = nameRaw.trim().slice(0, 60);
  if (!name) return { ok: false, error: "invalid" };
  const branch = await mainBranch(tx);
  if (!branch) return { ok: false, error: "no_branch" };
  const [row] = await tx
    .insert(rooms)
    .values({ clinicId: a.clinicId, branchId: branch.id, name })
    .returning({ id: rooms.id });
  await audit(tx, { ...base(a), action: "room.create", entity: "room", entityId: row.id });
  return { ok: true, id: row.id };
}

export async function setRoomActive(tx: Tx, a: Actor, id: string, active: boolean): Promise<{ ok: boolean }> {
  assertOwner(a);
  const rows = await tx.update(rooms).set({ active }).where(eq(rooms.id, id)).returning({ id: rooms.id });
  if (rows.length === 0) return { ok: false };
  await audit(tx, { ...base(a), action: active ? "room.resume" : "room.stop", entity: "room", entityId: id });
  return { ok: true };
}

// ───────────────────────── practitioner hours ─────────────────────────

/** Each practitioner's own hours (null = follow the branch). Only the ids asked for. */
export async function memberHoursMap(
  tx: Tx,
  ids: string[],
): Promise<Record<string, Record<string, [string, string][]> | null>> {
  if (ids.length === 0) return {};
  const rows = await tx
    .select({ id: members.id, hours: members.workingHours })
    .from(members)
    .where(inArray(members.id, ids));
  return Object.fromEntries(rows.map((r) => [r.id, r.hours ?? null]));
}

/** Owner: set one practitioner's own hours, or null to follow the branch again. */
export async function saveMemberHours(
  tx: Tx,
  a: Actor,
  memberId: string,
  hours: WorkingHours | null,
): Promise<{ ok: boolean }> {
  assertOwner(a);
  const rows = await tx
    .update(members)
    .set({ workingHours: hours ? compactHours(hours) : null })
    .where(and(eq(members.id, memberId), eq(members.isPractitioner, true)))
    .returning({ id: members.id });
  if (rows.length === 0) return { ok: false };
  await audit(tx, { ...base(a), action: "member.hours", entity: "member", entityId: memberId });
  return { ok: true };
}
