/** Measurements a clinic can track over time. Keys are stable; labels, units and valid ranges live here. */

export type MeasurementDef = {
  key: string;
  labelAr: string;
  labelEn: string;
  unit: string;
  min: number;
  max: number;
  /** For charts: a lower value is better (pain) so a drop reads as progress. */
  lowerIsBetter?: boolean;
};

const defs: MeasurementDef[] = [
  {
    key: "pain_vas",
    labelAr: "شدة الألم",
    labelEn: "Pain",
    unit: "/10",
    min: 0,
    max: 10,
    lowerIsBetter: true,
  },
  { key: "rom_flexion", labelAr: "مدى الحركة: ثني", labelEn: "ROM: flexion", unit: "°", min: 0, max: 200 },
  {
    key: "rom_extension",
    labelAr: "مدى الحركة: بسط",
    labelEn: "ROM: extension",
    unit: "°",
    min: 0,
    max: 100,
  },
  { key: "weight", labelAr: "الوزن", labelEn: "Weight", unit: "kg", min: 1, max: 400 },
  { key: "height", labelAr: "الطول", labelEn: "Height", unit: "cm", min: 30, max: 250 },
  { key: "pulse", labelAr: "النبض", labelEn: "Pulse", unit: "/min", min: 20, max: 250 },
  {
    key: "bp_systolic",
    labelAr: "الضغط الانقباضي",
    labelEn: "Systolic pressure",
    unit: "mmHg",
    min: 40,
    max: 300,
  },
];

export const CATALOG: Record<string, MeasurementDef> = Object.fromEntries(defs.map((d) => [d.key, d]));
export const getMeasurement = (key: string): MeasurementDef | null => CATALOG[key] ?? null;
