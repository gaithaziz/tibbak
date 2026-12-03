import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { clinicRoles, clinics, members, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import { DEFAULT_MATRIX } from "@/server/permissions/matrix";
import { changeRole } from "@/features/team/service";
import { archiveRole, createRole, listRoles, updateRole, validGrants } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe("validGrants", () => {
  it("allows only known permissions at the levels they allow", () => {
    expect(validGrants({ "finance.view": { level: "own" } })).toEqual({ "finance.view": { level: "own" } });
    expect(validGrants({ "cashbox.manage": { level: "own" } })).toBeNull();
    expect(validGrants({ "payments.discount": { level: "limit", maxPct: 150 } })).toBeNull();
    expect(validGrants({ "made.up": { level: "full" } })).toBeNull();
    expect(validGrants({})).toEqual({});
  });
});

describe.skipIf(!appUrl || !ownerUrl)("clinic roles (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const ownerUser = uuidv7();
  const staffUser = uuidv7();
  const ownerMember = uuidv7();
  const staffMember = uuidv7();
  const asOwner = {
    clinicId,
    userId: ownerUser,
    memberId: ownerMember,
    role: "owner" as const,
    discountLimitPct: null,
  };
  const asStaff = { ...asOwner, userId: staffUser, memberId: staffMember, role: "receptionist" as const };
  const inClinic = <T>(fn: Parameters<typeof runAsTenant<T>>[2]) => runAsTenant(app, clinicId, fn);

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values({ id: clinicId, slug: `cr-${clinicId.slice(-8)}`, nameAr: "عيادة" });
    await owner.insert(users).values([
      { id: ownerUser, name: "مالك", email: `${ownerUser}@t.test` },
      { id: staffUser, name: "موظف", email: `${staffUser}@t.test` },
    ]);
    await owner.insert(members).values([
      { id: ownerMember, clinicId, userId: ownerUser, role: "owner", status: "active" },
      { id: staffMember, clinicId, userId: staffUser, role: "receptionist", status: "active" },
    ]);
  });

  afterAll(async () => {
    await owner.execute(sql`delete from audit_log where clinic_id = ${clinicId}`);
    await owner.execute(sql`update members set custom_role_id = null where clinic_id = ${clinicId}`);
    await owner.execute(sql`delete from clinic_roles where clinic_id = ${clinicId}`);
    await owner.execute(sql`delete from members where clinic_id = ${clinicId}`);
    await owner.delete(clinics).where(eq(clinics.id, clinicId));
    await owner.execute(sql`delete from users where id in (${ownerUser}, ${staffUser})`);
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("only the owner manages roles", async () => {
    await expect(inClinic((tx) => listRoles(tx, asStaff))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("creates from a default role, edits, assigns, refuses to archive while used, then archives", async () => {
    const { id } = await inClinic((tx) =>
      createRole(tx, asOwner, { nameAr: "استقبال ومالية", nameEn: null, baseRole: "receptionist" }),
    );
    const [created] = await inClinic((tx) => listRoles(tx, asOwner));
    expect(created.grants).toEqual(DEFAULT_MATRIX.receptionist);

    expect(
      await inClinic((tx) =>
        updateRole(tx, asOwner, id, {
          nameAr: "استقبال ومالية",
          nameEn: null,
          grants: { "cashbox.manage": { level: "read" } },
        }),
      ),
    ).toEqual({ ok: false, error: "invalid_grant" });
    const grants = { ...DEFAULT_MATRIX.receptionist, "finance.view": { level: "full" } };
    expect(
      await inClinic((tx) =>
        updateRole(tx, asOwner, id, { nameAr: "استقبال ومالية", nameEn: "Front desk", grants }),
      ),
    ).toEqual({ ok: true });

    expect(await inClinic((tx) => changeRole(tx, asOwner, staffMember, `custom:${id}`))).toEqual({
      ok: true,
    });
    const [m] = await owner.select().from(members).where(eq(members.id, staffMember));
    expect(m.customRoleId).toBe(id);
    expect(m.role).toBe("receptionist");
    expect((await inClinic((tx) => listRoles(tx, asOwner)))[0].members).toBe(1);

    expect(await inClinic((tx) => archiveRole(tx, asOwner, id))).toEqual({ ok: false, error: "in_use" });
    expect(await inClinic((tx) => changeRole(tx, asOwner, staffMember, "assistant"))).toEqual({ ok: true });
    const [back] = await owner.select().from(members).where(eq(members.id, staffMember));
    expect(back.customRoleId).toBeNull();
    expect(await inClinic((tx) => archiveRole(tx, asOwner, id))).toEqual({ ok: true });
    expect(await inClinic((tx) => listRoles(tx, asOwner))).toHaveLength(0);
    expect(await inClinic((tx) => changeRole(tx, asOwner, staffMember, `custom:${id}`))).toEqual({
      ok: false,
      error: "not_found",
    });
    const [row] = await owner.select().from(clinicRoles).where(eq(clinicRoles.id, id));
    expect(row.archivedAt).not.toBeNull();
  });
});
