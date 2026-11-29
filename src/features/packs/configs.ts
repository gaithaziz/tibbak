import type { PackConfig } from "./types";

/** Tier 1 and the General pack. Tier 2 packs are config-only and arrive with M2.5. */

export const GENERAL: PackConfig = {
  key: "general",
  status: "draft",
  services: [
    { nameAr: "كشف", nameEn: "Consultation", durationMin: 20, priceJd: 15 },
    { nameAr: "مراجعة", nameEn: "Follow-up", durationMin: 15, priceJd: 10 },
    { nameAr: "إجراء صغير", nameEn: "Minor procedure", durationMin: 30, priceJd: 25 },
  ],
  widgets: ["forms", "measurements"],
  forms: ["vitals"],
  measurements: ["weight", "pulse", "bp_systolic"],
  summary: "measurement",
};

export const DENTAL: PackConfig = {
  key: "dental",
  status: "draft",
  services: [
    { nameAr: "فحص", nameEn: "Exam", durationMin: 20, priceJd: 15 },
    { nameAr: "تنظيف أسنان", nameEn: "Cleaning", durationMin: 30, priceJd: 25 },
    { nameAr: "حشوة", nameEn: "Filling", durationMin: 45, priceJd: 35 },
    { nameAr: "علاج عصب", nameEn: "Root canal", durationMin: 75, priceJd: 120 },
    { nameAr: "خلع", nameEn: "Extraction", durationMin: 30, priceJd: 30 },
    { nameAr: "تلبيس (تاج)", nameEn: "Crown", durationMin: 60, priceJd: 150 },
  ],
  widgets: ["tooth_chart", "treatment_plan", "photo_series", "forms"],
  forms: ["dental_history", "vitals"],
  measurements: [],
  summary: "tooth_chart",
};

export const PHYSIO: PackConfig = {
  key: "physio",
  status: "draft",
  services: [
    { nameAr: "تقييم أولي", nameEn: "Initial assessment", durationMin: 60, priceJd: 30 },
    { nameAr: "جلسة علاج طبيعي", nameEn: "Physiotherapy session", durationMin: 45, priceJd: 20 },
    { nameAr: "جلسة تأهيل", nameEn: "Rehabilitation session", durationMin: 60, priceJd: 25 },
  ],
  widgets: ["packages", "measurements", "forms", "body_chart", "exercises"],
  forms: ["physio_initial", "physio_followup", "vitals"],
  measurements: ["pain_vas", "rom_flexion", "rom_extension", "weight"],
  summary: "package_progress",
};
