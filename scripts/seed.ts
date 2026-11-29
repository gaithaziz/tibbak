/**
 * Fake demo data for local development: dental clinic «عيادة سمايل» at http://smile.localhost:3000
 * with three staff logins. All names, emails and numbers are invented; never seed real data.
 * Safe to run repeatedly.
 *
 * Demo logins (local development only):
 *   heba@smile.test   · owner         · password: DEMO_PASSWORD below
 *   omar@smile.test   · doctor
 *   rahaf@smile.test  · receptionist
 *   outsider@other.test · has an account but is not on Smile's team
 */
import { hashPassword } from "better-auth/crypto";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { phoneSearchKey } from "../src/lib/format";
import { createDb } from "../src/server/db";
import { accounts, branches, clinics, members, patients, services, users } from "../src/server/db/schema";
import { uuidv7 } from "../src/server/db/uuid";
import type { RoleKey } from "../src/server/permissions/matrix";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const DEMO_PASSWORD = "smile-demo-2026";

const STAFF: { email: string; name: string; role?: RoleKey; practitioner?: boolean }[] = [
  { email: "heba@smile.test", name: "د. هبة الخطيب", role: "owner", practitioner: true },
  { email: "omar@smile.test", name: "د. عمر النسور", role: "doctor", practitioner: true },
  { email: "rahaf@smile.test", name: "رهف خليل", role: "receptionist" },
  { email: "outsider@other.test", name: "حساب خارجي" },
];

async function main() {
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  const db = createDb(url, { max: 1 });

  // Clinic
  await db
    .insert(clinics)
    .values({
      slug: "smile",
      nameAr: "عيادة سمايل لطب الأسنان",
      nameEn: "Smile Dental Clinic",
      specialtyPack: "dental",
      status: "active",
    })
    .onConflictDoNothing({ target: clinics.slug });
  const [clinic] = await db.select().from(clinics).where(eq(clinics.slug, "smile"));

  // Branch and patients (first run only)
  const existingBranch = await db.select().from(branches).where(eq(branches.clinicId, clinic.id)).limit(1);
  if (existingBranch.length === 0) {
    const hours: [string, string][] = [
      ["09:00", "13:00"],
      ["14:00", "17:00"],
    ];
    await db.insert(branches).values({
      clinicId: clinic.id,
      name: "عبدون",
      address: "عبدون، عمّان",
      phone: "+96265921100",
      workingHours: { sat: hours, sun: hours, mon: hours, tue: hours, wed: hours, thu: [["09:00", "14:00"]] },
    });

    const demoPatients = [
      { nameAr: "ليث العمري", phone: "+962791234567", allergies: ["بنسلين"] },
      { nameAr: "سارة خليل", phone: "+962795331204", allergies: [] },
      { nameAr: "رنا حداد", phone: "+962786120045", allergies: [] },
      { nameAr: "محمد الزعبي", phone: "+962777440912", allergies: ["لاتكس"] },
    ];
    await db.insert(patients).values(
      demoPatients.map((p, i) => ({
        clinicId: clinic.id,
        fileNo: 1040 + i,
        nameAr: p.nameAr,
        phone: p.phone,
        phoneKey: phoneSearchKey(p.phone),
        alerts: { allergies: p.allergies, conditions: [], medications: [] },
        whatsappOptIn: true,
        dataConsentAt: new Date(),
      })),
    );
  }

  // Dental services (PLAN.md §5), first run only
  const existingServices = await db.select().from(services).where(eq(services.clinicId, clinic.id)).limit(1);
  if (existingServices.length === 0) {
    const dental: [string, string, number, number][] = [
      ["تنظيف أسنان", "Cleaning", 30, 25],
      ["حشوة", "Filling", 45, 35],
      ["فحص", "Exam", 20, 15],
      ["علاج عصب", "Root canal", 75, 120],
    ];
    await db.insert(services).values(
      dental.map(([nameAr, nameEn, durationMin, jd]) => ({
        clinicId: clinic.id,
        nameAr,
        nameEn,
        durationMin,
        priceFils: jd * 1000,
        packKey: "dental",
      })),
    );
  }

  // Staff accounts and memberships
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const person of STAFF) {
    let [user] = await db.select().from(users).where(eq(users.email, person.email));
    if (!user) {
      [user] = await db
        .insert(users)
        .values({ id: uuidv7(), email: person.email, name: person.name, emailVerified: true })
        .returning();
      await db.insert(accounts).values({
        id: uuidv7(),
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: passwordHash,
      });
    }
    if (person.role) {
      await db
        .insert(members)
        .values({
          clinicId: clinic.id,
          userId: user.id,
          role: person.role,
          isPractitioner: person.practitioner ?? false,
          status: "active",
        })
        .onConflictDoNothing();
    }
  }

  console.log(`Seeded «${clinic.nameAr}» → http://smile.localhost:3000 (logins: see scripts/seed.ts)`);
  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
