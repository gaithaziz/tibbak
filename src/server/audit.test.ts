import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, clinics } from "@/server/db/schema";
import { purgeClinics } from "@/server/db/test-cleanup";
import { uuidv7 } from "@/server/db/uuid";
import { SUPPORT_ACTOR_ROLE, audit, supportScope } from "./audit";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("audit rows under support (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const event = (action: string) => ({
    clinicId,
    actorUserId: uuidv7(),
    actorRole: "owner",
    action,
    entity: "service",
  });

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values({ id: clinicId, slug: `au-${clinicId.slice(-8)}`, nameAr: "عيادة" });
  });

  afterAll(async () => {
    await purgeClinics(owner, [clinicId]);
    await owner.$client.end();
    await app.$client.end();
  });

  it("marks rows written inside a support scope as platform support, and only those", async () => {
    await runAsTenant(app, clinicId, (tx) => audit(tx, event("service.update")));
    await supportScope.run({ support: true }, () =>
      runAsTenant(app, clinicId, (tx) => audit(tx, event("service.create"))),
    );
    await runAsTenant(app, clinicId, (tx) => audit(tx, event("service.archive")));
    const rows = await owner.select().from(auditLog).where(eq(auditLog.clinicId, clinicId));
    const role = Object.fromEntries(rows.map((r) => [r.action, r.actorRole]));
    expect(role).toEqual({
      "service.update": "owner",
      "service.create": SUPPORT_ACTOR_ROLE,
      "service.archive": "owner",
    });
  });
});
