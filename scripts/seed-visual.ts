/**
 * Local-only: fills the demo clinic with a realistic amount of FAKE data (patients, a busy calendar, invoices, payments,
 * expenses) so screens can be checked with real-looking content. Run after `pnpm db:seed`. Idempotent (skips if already filled).
 */
import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { phoneSearchKey } from "../src/lib/format";
import { createDb } from "../src/server/db";
import {
  appointments,
  branches,
  cashBoxes,
  clinics,
  expenses,
  invoiceItems,
  invoices,
  members,
  patients,
  payments,
  recurringExpenses,
  services,
} from "../src/server/db/schema";
import { addDays, dateKeyOf, localToUtc } from "../src/lib/tz";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const FIRST = [
  "محمد",
  "أحمد",
  "ليث",
  "عمر",
  "يوسف",
  "خالد",
  "سامي",
  "طارق",
  "زيد",
  "كرم",
  "سارة",
  "رنا",
  "لينا",
  "دانا",
  "هديل",
  "نور",
  "ميس",
  "ريم",
  "تالا",
  "جود",
];
const LAST = [
  "العمري",
  "الخطيب",
  "الزعبي",
  "حداد",
  "النسور",
  "المصري",
  "القاسم",
  "الطراونة",
  "العبادي",
  "الشوا",
  "بني هاني",
  "أبو ريشة",
  "الحجاوي",
  "الرفاعي",
  "السعدي",
];
const NOTES = [null, null, null, "يفضّل الصباح", "مراجعة بعد أسبوع", "حساسية من التخدير الموضعي؟ تأكد", null];

function rnd(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

async function main() {
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname))
    throw new Error("local database only");
  const db = createDb(url, { max: 1 });
  const rand = rnd(7);
  const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];

  const [clinic] = await db.select().from(clinics).where(eq(clinics.slug, "smile"));
  if (!clinic) throw new Error("run pnpm db:seed first");
  const [branch] = await db.select().from(branches).where(eq(branches.clinicId, clinic.id)).limit(1);
  const [{ n: existing }] = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from patients where clinic_id = ${clinic.id}`,
  );
  if (existing > 20) {
    console.log("already filled");
    await db.$client.end();
    return;
  }

  await db.delete(appointments).where(eq(appointments.clinicId, clinic.id)); // the 4 starter visits would overlap

  // More services
  const extra: [string, string, number, number][] = [
    ["تبييض أسنان", "Whitening", 60, 150],
    ["خلع ضرس", "Extraction", 30, 40],
    ["تقويم: متابعة", "Ortho follow-up", 20, 30],
    ["تلبيسة خزفية", "Ceramic crown", 60, 220],
  ];
  await db
    .insert(services)
    .values(
      extra.map(([nameAr, nameEn, durationMin, jd]) => ({
        clinicId: clinic.id,
        nameAr,
        nameEn,
        durationMin,
        priceFils: jd * 1000,
        packKey: "dental",
      })),
    );
  const svc = await db.select().from(services).where(eq(services.clinicId, clinic.id));

  // Patients
  const rows = [];
  for (let i = 0; i < 64; i++) {
    const nameAr = `${pick(FIRST)} ${pick(LAST)}${i % 9 === 0 ? " " + pick(LAST) : ""}`;
    const phone = `+9627${[7, 8, 9][i % 3]}${String(1000000 + Math.floor(rand() * 8999999))}`;
    rows.push({
      clinicId: clinic.id,
      fileNo: 1100 + i,
      nameAr,
      phone,
      phoneKey: phoneSearchKey(phone),
      sex: (i % 2 ? "female" : "male") as "male" | "female",
      alerts: {
        allergies: i % 7 === 0 ? ["بنسلين"] : [],
        conditions: i % 11 === 0 ? ["سكري"] : [],
        medications: i % 13 === 0 ? ["وارفارين"] : [],
      },
      whatsappOptIn: i % 4 !== 0,
      dataConsentAt: new Date(),
    });
  }
  await db.insert(patients).values(rows);
  const pts = await db.select().from(patients).where(eq(patients.clinicId, clinic.id));
  const docs = await db.select().from(members).where(eq(members.clinicId, clinic.id));
  const practitioners = docs.filter((m) => m.isPractitioner);
  const receptionist = docs.find((m) => m.role === "receptionist") ?? docs[0];

  // Appointments: 3 weeks back to 2 weeks ahead, 8–14 a day per practitioner
  const today = dateKeyOf(new Date());
  let invNo = 1;
  const boxes = new Map<string, string>();
  for (let d = -21; d <= 14; d++) {
    const day = addDays(today, d);
    const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (dow === 5) continue; // Friday closed
    for (const doc of practitioners) {
      let minutes = 9 * 60;
      const count = 6 + Math.floor(rand() * 5);
      for (let k = 0; k < count && minutes < 16 * 60; k++) {
        const s = pick(svc);
        const startsAt = localToUtc(day, minutes);
        const endsAt = new Date(startsAt.getTime() + s.durationMin * 60_000);
        minutes += s.durationMin + (rand() < 0.3 ? 15 : 0);
        if (minutes > 17 * 60) break;
        const past = d < 0;
        const isToday = d === 0;
        const r = rand();
        const status = past
          ? r < 0.8
            ? "completed"
            : r < 0.9
              ? "no_show"
              : "cancelled"
          : isToday
            ? (
                [
                  "completed",
                  "completed",
                  "in_session",
                  "arrived",
                  "confirmed",
                  "booked",
                  "booked",
                  "confirmed",
                ] as const
              )[k % 8]
            : r < 0.5
              ? "confirmed"
              : "booked";
        const patient = pick(pts);
        const [appt] = await db
          .insert(appointments)
          .values({
            clinicId: clinic.id,
            branchId: branch.id,
            patientId: patient.id,
            practitionerId: doc.id,
            serviceId: s.id,
            startsAt,
            endsAt,
            status,
            note: pick(NOTES),
            source: r > 0.92 ? "online" : "staff",
          })
          .returning();
        if (status !== "completed") continue;
        // Bill it; most pay in full, some pay part, a few nothing.
        const total = s.priceFils;
        const pr = rand();
        const paid = pr < 0.7 ? total : pr < 0.85 ? Math.round(total / 2000) * 1000 : 0;
        const [inv] = await db
          .insert(invoices)
          .values({
            clinicId: clinic.id,
            number: invNo++,
            patientId: patient.id,
            status: paid === total ? "paid" : paid > 0 ? "partially_paid" : "issued",
            subtotalFils: total,
            totalFils: total,
            paidFils: paid,
            issuedAt: endsAt,
          })
          .returning();
        await db
          .insert(invoiceItems)
          .values({
            clinicId: clinic.id,
            invoiceId: inv.id,
            appointmentId: appt.id,
            serviceId: s.id,
            description: s.nameAr,
            unitPriceFils: total,
          });
        if (paid > 0) {
          let box = boxes.get(day);
          if (!box) {
            const [b] = await db
              .insert(cashBoxes)
              .values({ clinicId: clinic.id, branchId: branch.id, date: day })
              .returning();
            box = b.id;
            boxes.set(day, box);
          }
          await db.insert(payments).values({
            clinicId: clinic.id,
            invoiceId: inv.id,
            patientId: patient.id,
            amountFils: paid,
            method: pick(["cash", "cash", "card", "cliq"] as const),
            receivedBy: receptionist.id,
            receivedAt: endsAt,
            cashBoxId: box,
          });
        }
      }
    }
  }

  // Expenses and recurring bills
  const createdBy = receptionist.id;
  await db.insert(recurringExpenses).values([
    {
      clinicId: clinic.id,
      category: "rent",
      amountFils: 900_000,
      dayOfMonth: 1,
      note: "إيجار العيادة",
      createdBy,
    },
    {
      clinicId: clinic.id,
      category: "salaries",
      amountFils: 450_000,
      dayOfMonth: 28,
      note: "راتب رهف خليل",
      createdBy,
    },
    {
      clinicId: clinic.id,
      category: "utilities",
      amountFils: 85_000,
      dayOfMonth: 15,
      note: "كهرباء ومياه",
      createdBy,
    },
  ]);
  const cats = ["materials", "lab", "utilities", "other"] as const;
  await db.insert(expenses).values(
    Array.from({ length: 14 }, (_, i) => ({
      clinicId: clinic.id,
      branchId: branch.id,
      category: cats[i % 4],
      amountFils: (20 + Math.floor(rand() * 180)) * 1000,
      date: addDays(today, -i * 2),
      note: ["مواد حشو", "مختبر الأسنان", "فاتورة إنترنت", "مستلزمات تعقيم"][i % 4],
      createdBy,
    })),
  );

  console.log(`Filled demo clinic: ${pts.length} patients, ${invNo - 1} invoices`);
  await db.$client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
