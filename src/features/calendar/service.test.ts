import { eq, inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cancelSeriesFrom,
  createAppointment,
  createSchedule,
  previewSchedule,
  packageHint,
  createWalkIn,
  findSlots,
  moveAppointment,
} from "@/features/appointments/service";
import { listAppointments } from "@/features/appointments/service";
import { localToUtc } from "@/lib/tz";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  appointments,
  branches,
  clinics,
  members,
  packages,
  patients,
  services,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import {
  addBlock,
  addRoom,
  blockedIntervals,
  listRooms,
  removeBlock,
  saveMemberHours,
  setRoomActive,
  type Actor,
} from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;
// 2030-01-06 is a Sunday; the branch is open 09:00–13:00.
const DAY = "2030-01-06";
const NEXT = "2030-01-13";
const at = (hm: string, day = DAY) => {
  const [h, m] = hm.split(":").map(Number);
  return localToUtc(day, h * 60 + m);
};

describe.skipIf(!appUrl || !ownerUrl)(
  "calendar blocks, rooms, hours, series, walk-ins (real Postgres)",
  () => {
    let owner: Db;
    let app: Db;
    const clinicA = uuidv7();
    const clinicB = uuidv7();
    const ids = { own: uuidv7(), rec: uuidv7(), d1: uuidv7(), d2: uuidv7() };
    const userIds = Object.fromEntries(Object.keys(ids).map((k) => [k, uuidv7()])) as Record<
      keyof typeof ids,
      string
    >;
    const roles: Record<keyof typeof ids, RoleKey> = {
      own: "owner",
      rec: "receptionist",
      d1: "doctor",
      d2: "doctor",
    };
    const actor = (k: keyof typeof ids, clinicId = clinicA): Actor => ({
      clinicId,
      userId: userIds[k],
      memberId: ids[k],
      role: roles[k],
    });
    const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
      runAsTenant(app, clinicId, fn);
    const patient = uuidv7();
    const patient2 = uuidv7();
    const service = uuidv7();
    let day = 0;
    /** A clean Sunday per test (two weeks apart, so a weekly series never reaches the next test's day). */
    const sunday = () => {
      const d = new Date(Date.UTC(2031, 0, 5 + 14 * day++)).toISOString().slice(0, 10);
      return d;
    };

    beforeAll(async () => {
      owner = createDb(ownerUrl!, { max: 1 });
      app = createDb(appUrl!, { max: 2 });
      await migrate(owner, { migrationsFolder: "./drizzle" });
      await owner.insert(clinics).values([
        { id: clinicA, slug: `ca-${clinicA.slice(-8)}`, nameAr: "أ" },
        { id: clinicB, slug: `cb-${clinicB.slice(-8)}`, nameAr: "ب" },
      ]);
      await owner.insert(branches).values({
        clinicId: clinicA,
        name: "ف",
        workingHours: { sun: [["09:00", "13:00"]], mon: [["09:00", "13:00"]] },
      });
      await owner.insert(branches).values({ clinicId: clinicB, name: "ف", workingHours: {} });
      await owner
        .insert(users)
        .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `د ${k}`, email: `${id}@test.test` })));
      await owner.insert(members).values(
        (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
          id: ids[k],
          clinicId: clinicA,
          userId: userIds[k],
          role: roles[k],
          isPractitioner: k.startsWith("d"),
          status: "active" as const,
        })),
      );
      await owner.insert(patients).values([
        {
          id: patient,
          clinicId: clinicA,
          fileNo: 1,
          nameAr: "مريض",
          phone: "+962793000001",
          phoneKey: "793000001",
        },
        {
          id: patient2,
          clinicId: clinicA,
          fileNo: 2,
          nameAr: "مريض ٢",
          phone: "+962793000002",
          phoneKey: "793000002",
        },
      ]);
      await owner
        .insert(services)
        .values({ id: service, clinicId: clinicA, nameAr: "جلسة", durationMin: 30, priceFils: 20_000 });
    });

    afterAll(async () => {
      await owner.delete(appointments).where(eq(appointments.clinicId, clinicA));
    });

    const book = (
      k: keyof typeof ids,
      practitioner: keyof typeof ids,
      start: Date,
      extra: object = {},
      who = actor(k),
    ) =>
      as(clinicA, (tx) =>
        createAppointment(tx, who, {
          patientId: patient,
          serviceId: service,
          practitionerId: ids[practitioner],
          startsAt: start,
          ...extra,
        }),
      );

    it("lets only the owner add and remove blocks, and validates them", async () => {
      const d = sunday();
      const ok = {
        kind: "once" as const,
        practitionerId: null,
        reason: "عطلة",
        startsAt: at("09:00", d),
        endsAt: at("10:00", d),
      };
      await expect(as(clinicA, (tx) => addBlock(tx, actor("rec"), ok))).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(as(clinicA, (tx) => addBlock(tx, actor("d1"), ok))).rejects.toBeInstanceOf(ForbiddenError);
      for (const bad of [{ reason: "  " }, { endsAt: at("09:00", d) }, { practitionerId: uuidv7() }])
        expect((await as(clinicA, (tx) => addBlock(tx, actor("own"), { ...ok, ...bad }))).ok).toBe(false);
      expect(
        await as(clinicA, (tx) =>
          addBlock(tx, actor("own"), {
            kind: "weekly",
            practitionerId: null,
            reason: "x",
            weekday: "funday",
            fromMin: 0,
            toMin: 60,
            activeFrom: null,
            activeUntil: null,
          }),
        ),
      ).toEqual({ ok: false, error: "invalid" });
      const made = await as(clinicA, (tx) => addBlock(tx, actor("own"), ok));
      expect(made.ok).toBe(true);
      if (!made.ok) return;
      await expect(as(clinicA, (tx) => removeBlock(tx, actor("rec"), made.id))).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(await as(clinicA, (tx) => removeBlock(tx, actor("own"), made.id))).toEqual({ ok: true });
      expect(await as(clinicA, (tx) => removeBlock(tx, actor("own"), made.id))).toEqual({ ok: false });
    });

    it("refuses booking into blocked time unless staff override, and the finder skips it", async () => {
      const d = sunday();
      const clinicWide = await as(clinicA, (tx) =>
        addBlock(tx, actor("own"), {
          kind: "once",
          practitionerId: null,
          reason: "عطلة رسمية",
          startsAt: at("09:00", d),
          endsAt: at("10:00", d),
        }),
      );
      expect(clinicWide.ok).toBe(true);
      const res = await book("rec", "d1", at("09:15", d));
      expect(res).toEqual({ ok: false, error: "blocked", reason: "عطلة رسمية" });
      expect((await book("rec", "d1", at("09:15", d), { overrideBlock: true })).ok).toBe(true);
      // The finder never offers blocked time, to anyone.
      const slots = await as(clinicA, (tx) =>
        findSlots(tx, actor("rec"), { serviceId: service, from: at("08:00", d), count: 6 }),
      );
      expect(slots.length).toBeGreaterThan(0);
      for (const s of slots)
        expect(
          s.start.getTime() >= at("10:00", d).getTime() || s.end.getTime() <= at("09:00", d).getTime(),
        ).toBe(true);
      // A removed block no longer blocks.
      if (clinicWide.ok) await as(clinicA, (tx) => removeBlock(tx, actor("own"), clinicWide.id));
      expect((await book("rec", "d2", at("09:15", d))).ok).toBe(true);
    });

    it("applies a personal block to that practitioner only; doctors see clinic and own blocks", async () => {
      const d = sunday();
      const mine = await as(clinicA, (tx) =>
        addBlock(tx, actor("own"), {
          kind: "once",
          practitionerId: ids.d1,
          reason: "دورة",
          startsAt: at("11:00", d),
          endsAt: at("12:00", d),
        }),
      );
      expect(mine.ok).toBe(true);
      expect(await book("rec", "d1", at("11:00", d))).toMatchObject({
        ok: false,
        error: "blocked",
        reason: "دورة",
      });
      expect((await book("rec", "d2", at("11:00", d))).ok).toBe(true);
      const seenBy = async (k: keyof typeof ids) =>
        (await as(clinicA, (tx) => blockedIntervals(tx, actor(k), at("00:00", d), at("23:00", d)))).map(
          (b) => b.reason,
        );
      expect(await seenBy("d1")).toContain("دورة");
      expect(await seenBy("d2")).not.toContain("دورة");
      expect(await seenBy("rec")).toContain("دورة");
    });

    it("keeps a clinic's blocks and rooms to itself", async () => {
      const d = sunday();
      await as(clinicA, (tx) =>
        addBlock(tx, actor("own"), {
          kind: "once",
          practitionerId: null,
          reason: "سر",
          startsAt: at("09:00", d),
          endsAt: at("10:00", d),
        }),
      );
      await as(clinicA, (tx) => addRoom(tx, actor("own"), "غرفة سرية"));
      const b = actor("own", clinicB);
      expect(await as(clinicB, (tx) => blockedIntervals(tx, b, at("00:00", d), at("23:00", d)))).toEqual([]);
      expect(await as(clinicB, (tx) => listRooms(tx, b, true))).toEqual([]);
    });

    it("warns about a busy room, lets staff override, and never accepts an inactive room", async () => {
      const d = sunday();
      const room = await as(clinicA, (tx) => addRoom(tx, actor("own"), "غرفة ١"));
      if (!room.ok) throw new Error("setup");
      await expect(as(clinicA, (tx) => addRoom(tx, actor("rec"), "x"))).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect((await book("rec", "d1", at("09:00", d), { roomId: room.id })).ok).toBe(true);
      expect(await book("rec", "d2", at("09:15", d), { roomId: room.id })).toEqual({
        ok: false,
        error: "room_busy",
      });
      expect((await book("rec", "d2", at("09:15", d), { roomId: room.id, overrideRoom: true })).ok).toBe(
        true,
      );
      // Moving into a busy room warns too.
      const other = await book("rec", "d2", at("11:00", d));
      if (!other.ok) throw new Error("setup");
      expect(
        await as(clinicA, (tx) =>
          moveAppointment(tx, actor("rec"), other.id, { startsAt: at("09:00", d), roomId: room.id }),
        ),
      ).toMatchObject({ ok: false });
      await as(clinicA, (tx) => setRoomActive(tx, actor("own"), room.id, false));
      expect(await book("rec", "d1", at("12:00", d), { roomId: room.id })).toEqual({
        ok: false,
        error: "room_not_found",
      });
      expect((await as(clinicA, (tx) => listRooms(tx, actor("rec")))).some((r) => r.id === room.id)).toBe(
        false,
      );
    });

    it("narrows a practitioner to their own hours, and goes back to the branch's when cleared", async () => {
      const d = sunday();
      const hours = {
        sat: [],
        sun: [["11:00", "13:00"] as [string, string]],
        mon: [],
        tue: [],
        wed: [],
        thu: [],
        fri: [],
      };
      await expect(
        as(clinicA, (tx) => saveMemberHours(tx, actor("rec"), ids.d1, hours)),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect(await as(clinicA, (tx) => saveMemberHours(tx, actor("own"), ids.d1, hours))).toEqual({
        ok: true,
      });
      const slots = await as(clinicA, (tx) =>
        findSlots(tx, actor("rec"), {
          serviceId: service,
          practitionerId: ids.d1,
          from: at("08:00", d),
          count: 3,
        }),
      );
      expect(slots[0].start.getTime()).toBe(at("11:00", d).getTime());
      const d2 = await as(clinicA, (tx) =>
        findSlots(tx, actor("rec"), {
          serviceId: service,
          practitionerId: ids.d2,
          from: at("08:00", d),
          count: 1,
        }),
      );
      expect(d2[0].start.getTime()).toBe(at("09:00", d).getTime());
      expect(await as(clinicA, (tx) => saveMemberHours(tx, actor("own"), ids.d1, null))).toEqual({
        ok: true,
      });
      const back = await as(clinicA, (tx) =>
        findSlots(tx, actor("rec"), {
          serviceId: service,
          practitionerId: ids.d1,
          from: at("08:00", d),
          count: 1,
        }),
      );
      expect(back[0].start.getTime()).toBe(at("09:00", d).getTime());
      expect(await as(clinicA, (tx) => saveMemberHours(tx, actor("own"), ids.rec, null))).toEqual({
        ok: false,
      });
    });

    it("books a weekly series, reports what couldn't be placed, never forces the rest", async () => {
      const d = sunday();
      const next = new Date(
        Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + 7),
      )
        .toISOString()
        .slice(0, 10);
      await as(clinicA, (tx) =>
        addBlock(tx, actor("own"), {
          kind: "once",
          practitionerId: null,
          reason: "عطلة",
          startsAt: at("09:00", next),
          endsAt: at("10:00", next),
        }),
      );
      const res = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: patient,
          serviceId: service,
          practitionerId: ids.d1,
          startsAt: at("09:30", d),
          days: [],
          end: { kind: "weeks", weeks: 3 },
          overrideBlock: true,
        }),
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.placed).toHaveLength(2);
      expect(res.failed).toEqual([{ startsAt: at("09:30", next), error: "blocked", reason: "عطلة" }]);
      const rows = await owner.select().from(appointments).where(eq(appointments.patientId, patient));
      const times = rows
        .filter((r) => res.placed.some((p) => p.id === r.id))
        .map((r) => r.startsAt.getTime());
      expect(times).toContain(at("09:30", d).getTime());
      // Nothing placeable is a plain failure; a bad patient is too.
      const none = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: patient,
          serviceId: service,
          practitionerId: ids.d1,
          startsAt: at("09:30", next),
          days: [],
          end: { kind: "weeks", weeks: 1 },
        }),
      );
      expect(none).toMatchObject({ ok: false, error: "blocked" });
      const bad = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: uuidv7(),
          serviceId: service,
          practitionerId: ids.d1,
          startsAt: at("10:30", d),
          days: [],
          end: { kind: "weeks", weeks: 4 },
        }),
      );
      expect(bad).toMatchObject({ ok: false, error: "patient_not_found" });
      // Capped at 13 weeks.
      const big = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: patient2,
          serviceId: service,
          practitionerId: ids.d2,
          startsAt: at("12:00", d),
          days: [],
          end: { kind: "weeks", weeks: 99 },
        }),
      );
      expect(big.ok && big.placed.length + big.failed.length).toBe(13);
    });

    it("books several days a week, previews clashes and skips unticked days", async () => {
      // Far from the other tests' Sundays: 2033-01-02 is a Sunday.
      const d = "2033-01-02";
      const tue = "2033-01-04";
      await as(clinicA, (tx) =>
        createAppointment(tx, actor("rec"), {
          patientId: patient2,
          serviceId: service,
          practitionerId: ids.d1,
          startsAt: at("17:00", tue),
        }),
      );
      const rule = {
        serviceId: service,
        practitionerId: ids.d1,
        startsAt: at("16:00", d),
        days: [
          { day: "tue" as const, minutes: 17 * 60 },
          { day: "thu" as const, minutes: 16 * 60 },
        ],
        end: { kind: "weeks" as const, weeks: 2 },
      };
      const preview = await as(clinicA, (tx) => previewSchedule(tx, actor("rec"), rule));
      expect(preview.ok).toBe(true);
      if (!preview.ok) return;
      expect(preview.visits).toHaveLength(6);
      expect(preview.visits.filter((v) => v.problem).map((v) => [v.startsAt.getTime(), v.problem])).toEqual([
        [at("17:00", tue).getTime(), "overlap"],
      ]);
      // Staff untick the clash and the last Thursday: four visits, one series.
      const res = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), { ...rule, patientId: patient, skip: [tue, "2033-01-13"] }),
      );
      expect(res.ok && res.placed.length).toBe(4);
      expect(res.ok && res.failed).toEqual([]);
      if (!res.ok) return;
      const rows = await owner
        .select()
        .from(appointments)
        .where(
          inArray(
            appointments.id,
            res.placed.map((p) => p.id),
          ),
        );
      expect(new Set(rows.map((r) => r.seriesId)).size).toBe(1);
      expect(rows.map((r) => r.startsAt.getTime()).sort()).toEqual(
        [at("16:00", d), at("16:00", "2033-01-06"), at("16:00", "2033-01-09"), at("17:00", "2033-01-11")]
          .map((x) => x.getTime())
          .sort(),
      );
      // Everything skipped: nothing to book.
      const empty = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          ...rule,
          patientId: patient,
          end: { kind: "sessions", sessions: 1 },
          skip: [d],
        }),
      );
      expect(empty).toMatchObject({ ok: false, error: "empty_schedule" });
    });

    it("registers a walk-in as arrived with the first free practitioner", async () => {
      const d = sunday();
      const now = at("09:10", d);
      const first = await as(clinicA, (tx) =>
        createWalkIn(tx, actor("rec"), { patientId: patient, serviceId: service }, now),
      );
      expect(first).toMatchObject({ ok: true });
      if (!first.ok) return;
      const [row] = await owner.select().from(appointments).where(eq(appointments.id, first.id));
      expect(row).toMatchObject({
        status: "arrived",
        source: "walk_in",
        practitionerId: first.practitionerId,
      });
      expect(row.arrivedAt?.getTime()).toBe(now.getTime());
      // That practitioner is busy now, so the next walk-in goes to the other one; then nobody is free.
      const second = await as(clinicA, (tx) =>
        createWalkIn(tx, actor("rec"), { patientId: patient2, serviceId: service }, now),
      );
      expect(second.ok && second.practitionerId).not.toBe(first.practitionerId);
      expect(
        await as(clinicA, (tx) =>
          createWalkIn(tx, actor("rec"), { patientId: patient, serviceId: service }, now),
        ),
      ).toEqual({ ok: false, error: "no_free_practitioner" });
      // A doctor can only register a walk-in for themselves.
      const later = at("11:10", d);
      const mine = await as(clinicA, (tx) =>
        createWalkIn(tx, actor("d2"), { patientId: patient, serviceId: service }, later),
      );
      expect(mine).toMatchObject({ ok: true, practitionerId: ids.d2 });
      expect(
        await as(clinicA, (tx) =>
          createWalkIn(tx, actor("own"), { patientId: patient, serviceId: uuidv7() }, later),
        ),
      ).toEqual({ ok: false, error: "service_not_found" });
    });

    it("skips a practitioner whose time is blocked for a walk-in", async () => {
      const d = sunday();
      const now = at("09:10", d);
      await as(clinicA, (tx) =>
        addBlock(tx, actor("own"), {
          kind: "once",
          practitionerId: ids.d1,
          reason: "إجازة",
          startsAt: at("09:00", d),
          endsAt: at("13:00", d),
        }),
      );
      const r = await as(clinicA, (tx) =>
        createWalkIn(tx, actor("rec"), { patientId: patient, serviceId: service }, now),
      );
      expect(r).toMatchObject({ ok: true, practitionerId: ids.d2 });
    });
    it("tells each visit of a series where it sits, even when the rest is outside the viewed range", async () => {
      const d = sunday();
      const res = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: patient2,
          serviceId: service,
          practitionerId: ids.d2,
          startsAt: at("15:45", d),
          days: [],
          end: { kind: "weeks", weeks: 3 },
        }),
      );
      if (!res.ok) throw new Error("setup");
      const placed = [...res.placed].sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
      // View only the second week: the position still counts the whole series.
      const from = new Date(placed[1].startsAt.getTime() - 60_000);
      const to = new Date(placed[1].startsAt.getTime() + 60_000);
      const seen = await as(clinicA, (tx) => listAppointments(tx, actor("rec"), { from, to }));
      expect(seen.find((a) => a.id === placed[1].id)?.seriesPosition).toEqual({ n: 2, total: 3 });
    });
    it("links a series, and cancels this visit and the rest, leaving earlier and finished ones", async () => {
      const d = sunday();
      const res = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: patient,
          serviceId: service,
          practitionerId: ids.d1,
          startsAt: at("11:30", d),
          days: [],
          end: { kind: "weeks", weeks: 4 },
        }),
      );
      if (!res.ok) throw new Error("setup");
      const rows = await owner.select().from(appointments).where(eq(appointments.patientId, patient));
      const mine = rows
        .filter((r) => res.placed.some((p) => p.id === r.id))
        .sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
      expect(new Set(mine.map((r) => r.seriesId)).size).toBe(1);
      expect(mine[0].seriesId).not.toBeNull();
      await owner.update(appointments).set({ status: "completed" }).where(eq(appointments.id, mine[0].id));
      const out = await as(clinicA, (tx) => cancelSeriesFrom(tx, actor("rec"), mine[1].id));
      expect(out).toEqual({ ok: true, cancelled: 3 });
      const after = await owner
        .select()
        .from(appointments)
        .where(eq(appointments.seriesId, mine[0].seriesId!));
      expect(after.filter((r) => r.status === "cancelled")).toHaveLength(3);
      expect(after.find((r) => r.id === mine[0].id)?.status).toBe("completed");
      const single = await book("rec", "d2", at("12:30", d));
      if (!single.ok) throw new Error("setup");
      expect(await as(clinicA, (tx) => cancelSeriesFrom(tx, actor("rec"), single.id))).toEqual({
        ok: false,
        error: "not_series",
      });
      expect(await as(clinicA, (tx) => cancelSeriesFrom(tx, actor("rec"), uuidv7()))).toEqual({
        ok: false,
        error: "not_found",
      });
      const other = await as(clinicA, (tx) =>
        createSchedule(tx, actor("rec"), {
          patientId: patient2,
          serviceId: service,
          practitionerId: ids.d1,
          startsAt: at("10:30", d),
          days: [],
          end: { kind: "weeks", weeks: 2 },
        }),
      );
      if (!other.ok) throw new Error("setup");
      await expect(
        as(clinicA, (tx) => cancelSeriesFrom(tx, actor("d2"), other.placed[0].id)),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("says which session of the package a new booking would be", async () => {
      const fresh = uuidv7();
      await owner.insert(patients).values({
        id: fresh,
        clinicId: clinicA,
        fileNo: 99,
        nameAr: "مريض باقة",
        phone: "+962793000099",
        phoneKey: "793000099",
      });
      const [{ id: pkg }] = await owner
        .insert(packages)
        .values({
          clinicId: clinicA,
          patientId: fresh,
          serviceId: service,
          sessionsTotal: 3,
          sessionsUsed: 1,
          priceFils: 60_000,
        })
        .returning({ id: packages.id });
      const hint = () => as(clinicA, (tx) => packageHint(tx, actor("rec"), fresh, service));
      expect(await hint()).toMatchObject({ nth: 2, total: 3 });
      const d = sunday();
      const bookFresh = (hm: string) =>
        as(clinicA, (tx) =>
          createAppointment(tx, actor("rec"), {
            patientId: fresh,
            serviceId: service,
            practitionerId: ids.d2,
            startsAt: at(hm, d),
          }),
        );
      await bookFresh("09:00");
      expect(await hint()).toMatchObject({ nth: 3, total: 3, left: 1 });
      await bookFresh("10:00");
      expect(await hint()).toBeNull(); // every session is used or booked
      expect(await as(clinicA, (tx) => packageHint(tx, actor("rec"), patient, service))).toBeNull();
      await owner.update(packages).set({ cancelledAt: new Date() }).where(eq(packages.id, pkg));
      expect(await hint()).toBeNull();
    });
  },
);

void NEXT;
