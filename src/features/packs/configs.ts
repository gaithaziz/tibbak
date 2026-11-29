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
  widgets: ["forms", "measurements", "body_chart", "photo_series"],
  forms: ["diagnosis", "vitals"],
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
  forms: ["dental_history", "diagnosis", "vitals"],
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
  widgets: ["packages", "measurements", "forms", "body_chart", "photo_series", "exercises"],
  forms: ["physio_initial", "physio_followup", "diagnosis", "vitals"],
  measurements: ["pain_vas", "rom_flexion", "rom_extension", "weight"],
  summary: "package_progress",
  exercises: [
    {
      nameAr: "رفع الساق المستقيمة",
      nameEn: "Straight leg raise",
      instructions:
        "استلقِ على ظهرك وثنِ ركبة واحدة. ارفع الساق الأخرى مستقيمة إلى ارتفاع الركبة المثنية، ثم أنزلها ببطء.",
    },
    {
      nameAr: "تمرين الجسر",
      nameEn: "Bridge",
      instructions:
        "استلقِ على ظهرك والركبتان مثنيتان. ارفع الحوض حتى يستقيم الجسم من الكتفين إلى الركبتين، ثم أنزله ببطء.",
    },
    {
      nameAr: "إطالة أوتار الركبة",
      nameEn: "Hamstring stretch",
      instructions:
        "اجلس وأمدّد ساقًا للأمام. انحنِ بظهر مستقيم نحو القدم حتى تشعر بشدّ خلف الفخذ، وثبّت دون ألم.",
    },
    {
      nameAr: "رفع الكعبين",
      nameEn: "Heel raise",
      instructions: "قف ممسكًا بحافة ثابتة. ارفع الكعبين ببطء إلى أعلى ما تستطيع، ثم أنزلهما.",
    },
    {
      nameAr: "دوران الكتف",
      nameEn: "Shoulder circles",
      instructions: "قف باسترخاء وارسم بكتفيك دوائر كبيرة إلى الخلف ببطء، ثم إلى الأمام.",
    },
    {
      nameAr: "إطالة الرقبة الجانبية",
      nameEn: "Lateral neck stretch",
      instructions: "اجلس بظهر مستقيم. أمِل رأسك نحو كتف واحد حتى تشعر بشدّ جانب الرقبة، ثم بدّل الجانب.",
    },
    {
      nameAr: "القطة والجمل",
      nameEn: "Cat-camel",
      instructions: "على اليدين والركبتين، قوّس الظهر إلى الأعلى ثم أنزله إلى الأسفل ببطء مع التنفس.",
    },
    {
      nameAr: "ثني الركبة جالسًا",
      nameEn: "Seated knee flexion",
      instructions: "اجلس على كرسي وأمدّد الركبة ثم اثنِها ببطء إلى أقصى مدى مريح.",
    },
  ],
};

/** Tier 2 packs: configuration only (services, enabled widgets, forms, tracked measurements). All are drafts until a clinician reviews them (PLAN §13). */
type Tier2 = {
  key: string;
  services: [string, string, number, number][];
  widgets?: PackConfig["widgets"];
  forms?: string[];
  measurements?: string[];
  summary?: PackConfig["summary"];
};

const tier2 = (t: Tier2): PackConfig => ({
  key: t.key,
  status: "draft",
  services: t.services.map(([nameAr, nameEn, durationMin, priceJd]) => ({
    nameAr,
    nameEn,
    durationMin,
    priceJd,
  })),
  widgets: t.widgets ?? ["forms", "measurements"],
  forms: t.forms ?? ["diagnosis", "vitals"],
  measurements: t.measurements ?? ["weight", "pulse", "bp_systolic"],
  summary: t.summary === undefined ? "measurement" : t.summary,
});

export const TIER2: PackConfig[] = [
  tier2({
    key: "dermatology",
    widgets: ["forms", "photo_series", "body_chart"],
    measurements: [],
    summary: null,
    services: [
      ["كشف جلدية", "Dermatology consultation", 20, 25],
      ["متابعة", "Follow-up", 15, 15],
      ["إزالة ثآليل", "Wart removal", 30, 40],
      ["خزعة جلدية", "Skin biopsy", 30, 60],
    ],
  }),
  tier2({
    key: "aesthetics",
    widgets: ["forms", "photo_series", "packages", "body_chart"],
    measurements: [],
    summary: "package_progress",
    services: [
      ["استشارة تجميل", "Aesthetic consultation", 20, 20],
      ["جلسة ليزر", "Laser session", 30, 50],
      ["بوتوكس", "Botox", 30, 150],
      ["فيلر", "Filler", 45, 200],
      ["تنظيف بشرة", "Facial cleansing", 45, 35],
    ],
  }),
  tier2({
    key: "pediatrics",
    measurements: ["weight", "height", "pulse"],
    services: [
      ["كشف أطفال", "Pediatric consultation", 20, 15],
      ["متابعة نمو", "Growth follow-up", 15, 10],
      ["تطعيم", "Vaccination", 10, 12],
      ["كشف حديث الولادة", "Newborn check", 30, 20],
    ],
  }),
  tier2({
    key: "internal",
    services: [
      ["كشف باطنية", "Internal medicine consultation", 20, 20],
      ["مراجعة", "Follow-up", 15, 12],
      ["قياس سكر وضغط", "Sugar and pressure check", 10, 5],
      ["تخطيط قلب", "ECG", 15, 15],
    ],
  }),
  tier2({
    key: "obgyn",
    measurements: ["weight", "bp_systolic"],
    services: [
      ["كشف نسائية", "Gynecology consultation", 20, 20],
      ["متابعة حمل", "Antenatal visit", 20, 20],
      ["فحص بالموجات فوق الصوتية", "Ultrasound", 20, 25],
      ["مسحة عنق الرحم", "Pap smear", 20, 25],
    ],
  }),
  tier2({
    key: "ent",
    widgets: ["forms"],
    measurements: [],
    summary: null,
    services: [
      ["كشف أنف وأذن وحنجرة", "ENT consultation", 20, 20],
      ["تنظيف أذن", "Ear cleaning", 15, 12],
      ["منظار أنف", "Nasal endoscopy", 20, 30],
      ["فحص سمع", "Hearing test", 20, 20],
    ],
  }),
  tier2({
    key: "ophthalmology",
    widgets: ["forms"],
    measurements: [],
    summary: null,
    services: [
      ["كشف عيون", "Eye consultation", 20, 20],
      ["قياس نظر", "Refraction", 20, 15],
      ["قياس ضغط العين", "Eye pressure", 10, 10],
      ["فحص قاع العين", "Fundus exam", 20, 20],
    ],
  }),
  tier2({
    key: "orthopedics",
    widgets: ["forms", "measurements", "photo_series", "body_chart", "treatment_plan"],
    measurements: ["pain_vas", "rom_flexion", "rom_extension"],
    summary: "measurement",
    services: [
      ["كشف عظام", "Orthopedic consultation", 20, 25],
      ["مراجعة", "Follow-up", 15, 15],
      ["تجبير", "Casting", 30, 40],
      ["حقن مفصل", "Joint injection", 20, 50],
    ],
  }),
  tier2({
    key: "cardiology",
    measurements: ["bp_systolic", "pulse", "weight"],
    services: [
      ["كشف قلب", "Cardiology consultation", 20, 30],
      ["تخطيط قلب", "ECG", 15, 15],
      ["إيكو قلب", "Echocardiogram", 30, 50],
      ["جهاز ضغط 24 ساعة", "24-hour BP monitor", 15, 40],
    ],
  }),
  tier2({
    key: "urology",
    widgets: ["forms"],
    measurements: [],
    summary: null,
    services: [
      ["كشف مسالك بولية", "Urology consultation", 20, 25],
      ["مراجعة", "Follow-up", 15, 15],
      ["فحص بالموجات فوق الصوتية", "Ultrasound", 20, 25],
      ["منظار مثانة", "Cystoscopy", 30, 80],
    ],
  }),
  tier2({
    key: "nutrition",
    widgets: ["forms", "measurements", "packages"],
    measurements: ["weight", "height"],
    summary: "measurement",
    services: [
      ["استشارة تغذية", "Nutrition consultation", 30, 20],
      ["متابعة", "Follow-up", 20, 12],
      ["تحليل جسم", "Body composition", 20, 10],
    ],
  }),
  tier2({
    key: "speech_ot",
    widgets: ["forms", "packages"],
    measurements: [],
    summary: "package_progress",
    services: [
      ["تقييم أولي", "Initial assessment", 60, 30],
      ["جلسة نطق", "Speech session", 45, 20],
      ["جلسة علاج وظيفي", "Occupational therapy session", 45, 20],
    ],
  }),
];
