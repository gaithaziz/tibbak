/**
 * Fake demo data for local development: one dental clinic «عيادة سمايل» at smile.localhost:3000.
 * All names and numbers are invented. Never seed real patient data.
 */
import { config } from "dotenv";
import { createDb } from "../src/server/db";
import { branches, clinics, patients } from "../src/server/db/schema";
import { phoneSearchKey } from "../src/lib/format";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main() {
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  const db = createDb(url, { max: 1 });

  const [clinic] = await db
    .insert(clinics)
    .values({
      slug: "smile",
      nameAr: "عيادة سمايل لطب الأسنان",
      nameEn: "Smile Dental Clinic",
      specialtyPack: "dental",
      status: "active",
    })
    .onConflictDoNothing({ target: clinics.slug })
    .returning();

  if (!clinic) {
    console.log("Demo clinic already exists; nothing to do.");
    await db.$client.end();
    return;
  }

  await db.insert(branches).values({
    clinicId: clinic.id,
    name: "عبدون",
    address: "عبدون، عمّان",
    phone: "+96265921100",
    workingHours: {
      sat: [
        ["09:00", "13:00"],
        ["14:00", "17:00"],
      ],
      sun: [
        ["09:00", "13:00"],
        ["14:00", "17:00"],
      ],
      mon: [
        ["09:00", "13:00"],
        ["14:00", "17:00"],
      ],
      tue: [
        ["09:00", "13:00"],
        ["14:00", "17:00"],
      ],
      wed: [
        ["09:00", "13:00"],
        ["14:00", "17:00"],
      ],
      thu: [["09:00", "14:00"]],
    },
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

  console.log(`Seeded «${clinic.nameAr}» → http://smile.localhost:3000`);
  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
