import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StaffActor } from "@/server/action";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { accounts, clinics, members, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { findActiveMember } from "@/server/members";
import { ForbiddenError } from "@/server/permissions/errors";
import { addMember, changeRole, listTeam, resetPassword, setActive, setPractitioner } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("team management (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const ownerUser = uuidv7();
  const otherUser = uuidv7(); // an account that exists already (not created by this clinic)
  const tag = clinicId.slice(-8);
  let ownerMember = "";
  let otherMember = "";
  let asOwner: StaffActor;
  let asReceptionist: StaffActor;

  const inClinic = <T>(fn: (tx: Parameters<Parameters<typeof runAsTenant<T>>[2]>[0]) => Promise<T>) =>
    runAsTenant(app, clinicId, fn);

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values({ id: clinicId, slug: `team-${tag}`, nameAr: "عيادة", plan: "basic" });
    await owner.insert(users).values([
      { id: ownerUser, name: "المالك", email: `o-${tag}@test.test` },
      { id: otherUser, name: "قديم", email: `old-${tag}@test.test` },
    ]);
    const [o] = await owner
      .insert(members)
      .values({ clinicId, userId: ownerUser, role: "owner", isPractitioner: true, status: "active" })
      .returning();
    const [x] = await owner
      .insert(members)
      .values({ clinicId, userId: otherUser, role: "receptionist", status: "active" })
      .returning();
    ownerMember = o.id;
    otherMember = x.id;
    asOwner = { clinicId, userId: ownerUser, memberId: ownerMember, role: "owner", discountLimitPct: null };
    asReceptionist = {
      clinicId,
      userId: otherUser,
      memberId: otherMember,
      role: "receptionist",
      discountLimitPct: null,
    };
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.execute(sql`delete from audit_log where clinic_id = ${clinicId}`);
    await owner.execute(
      sql`delete from sessions where user_id in (select user_id from members where clinic_id = ${clinicId})`,
    );
    const ids = (
      await owner.select({ id: members.userId }).from(members).where(eq(members.clinicId, clinicId))
    ).map((r) => r.id);
    await owner.delete(members).where(eq(members.clinicId, clinicId));
    for (const id of ids) {
      await owner.delete(accounts).where(eq(accounts.userId, id));
      await owner.delete(users).where(eq(users.id, id));
    }
    await owner.delete(clinics).where(eq(clinics.id, clinicId));
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("only the owner may manage the team", async () => {
    await expect(inClinic((tx) => listTeam(tx, asReceptionist))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      inClinic((tx) =>
        addMember(tx, asReceptionist, {
          name: "x",
          email: "x@test.test",
          role: "doctor",
          isPractitioner: false,
        }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("adds a member with a one-time password and refuses an email that already has an account", async () => {
    const res = await inClinic((tx) =>
      addMember(tx, asOwner, {
        name: "منى",
        email: `mona-${tag}@test.test`,
        role: "receptionist",
        isPractitioner: false,
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.oneTimePassword).toHaveLength(12);
    const [u] = await owner
      .select()
      .from(users)
      .where(eq(users.email, `mona-${tag}@test.test`));
    expect(u.mustChangePassword).toBe(true);
    const dup = await inClinic((tx) =>
      addMember(tx, asOwner, {
        name: "x",
        email: `OLD-${tag}@test.test`,
        role: "doctor",
        isPractitioner: false,
      }),
    );
    expect(dup).toEqual({ ok: false, error: "email_unavailable" });
  });

  it("enforces practitioner seats on add and on turning someone into one, and never removes anyone", async () => {
    // basic = 3 seats; the owner already uses one.
    for (const n of [1, 2]) {
      const r = await inClinic((tx) =>
        addMember(tx, asOwner, {
          name: `د${n}`,
          email: `d${n}-${tag}@test.test`,
          role: "doctor",
          isPractitioner: true,
        }),
      );
      expect(r.ok).toBe(true);
    }
    const full = await inClinic((tx) =>
      addMember(tx, asOwner, {
        name: "د3",
        email: `d3-${tag}@test.test`,
        role: "doctor",
        isPractitioner: true,
      }),
    );
    expect(full).toEqual({ ok: false, error: "seat_limit" });
    expect(await inClinic((tx) => setPractitioner(tx, asOwner, otherMember, true))).toEqual({
      ok: false,
      error: "seat_limit",
    });
    const team = await inClinic((tx) => listTeam(tx, asOwner));
    expect(team.seats).toEqual({ limit: 3, used: 3 });
    expect(team.rows.filter((r) => r.status === "active")).toHaveLength(5);
    // A non-practitioner can still be added.
    expect(
      (
        await inClinic((tx) =>
          addMember(tx, asOwner, {
            name: "ع",
            email: `a-${tag}@test.test`,
            role: "assistant",
            isPractitioner: false,
          }),
        )
      ).ok,
    ).toBe(true);
  });

  it("protects the owner and the actor; a disabled member can't get in and frees nothing wrongly", async () => {
    expect(await inClinic((tx) => setActive(tx, asOwner, ownerMember, false))).toEqual({
      ok: false,
      error: "self",
    });
    expect(await inClinic((tx) => changeRole(tx, asOwner, ownerMember, "doctor"))).toEqual({
      ok: false,
      error: "owner_protected",
    });
    expect((await inClinic((tx) => setActive(tx, asOwner, otherMember, false))).ok).toBe(true);
    expect(await runAsTenant(app, clinicId, (tx) => findActiveMember(tx, otherUser))).toBeNull();
    expect((await inClinic((tx) => setActive(tx, asOwner, otherMember, true))).ok).toBe(true);
    expect(await runAsTenant(app, clinicId, (tx) => findActiveMember(tx, otherUser))).not.toBeNull();
    expect((await inClinic((tx) => changeRole(tx, asOwner, otherMember, "accountant"))).ok).toBe(true);
  });

  it("issues a new one-time password only for accounts this clinic created", async () => {
    expect(await inClinic((tx) => resetPassword(tx, asOwner, otherMember))).toEqual({
      ok: false,
      error: "not_managed",
    });
    const team = await inClinic((tx) => listTeam(tx, asOwner));
    const mona = team.rows.find((r) => r.email === `mona-${tag}@test.test`)!;
    const res = await inClinic((tx) => resetPassword(tx, asOwner, mona.memberId));
    expect(res.ok).toBe(true);
  });

  it("limits repeated refusals so emails can't be probed", async () => {
    let last: unknown;
    for (let i = 0; i < 6; i++) {
      last = await inClinic((tx) =>
        addMember(tx, asOwner, {
          name: "x",
          email: `OLD-${tag}@test.test`,
          role: "doctor",
          isPractitioner: false,
        }),
      );
    }
    expect(last).toEqual({ ok: false, error: "too_many" });
  });

  it("stops a clinic resetting an account that is now shared with another clinic", async () => {
    const team = await inClinic((tx) => listTeam(tx, asOwner));
    const mona = team.rows.find((r) => r.email === `mona-${tag}@test.test`)!;
    // The platform gives Mona a role elsewhere: the flag is cleared.
    await owner.update(users).set({ managedByClinicId: null }).where(eq(users.id, mona.userId));
    expect(await inClinic((tx) => resetPassword(tx, asOwner, mona.memberId))).toEqual({
      ok: false,
      error: "not_managed",
    });
  });

  it("can't touch a member of another clinic", async () => {
    const stranger = uuidv7();
    expect(await inClinic((tx) => setActive(tx, asOwner, stranger, false))).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});
