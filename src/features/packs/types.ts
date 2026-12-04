/**
 * A specialty pack is configuration plus the widgets it turns on (docs/DOMAIN.md › Specialty packs).
 * Later milestones add note templates and tracked measurements per pack; this is the shared shape.
 */

export type WidgetKey =
  | "forms"
  /** The Progress tab (charts of tracked measurements): physiotherapy only (owner, 2026-12-04). */
  | "measurements"
  | "packages"
  | "body_chart"
  | "photo_series"
  | "treatment_plan"
  | "tooth_chart"
  | "exercises";

/** What the patient side panel's specialty block shows (PLAN §7 › Patient side panel, item 5). */
export type SummaryKind = "tooth_chart" | "package_progress" | "measurement" | null;

export type SeedService = {
  nameAr: string;
  nameEn: string;
  durationMin: number;
  /** Suggested price in JD; the owner edits it. Stored as integer fils. */
  priceJd: number;
};

export type SeedExercise = { nameAr: string; nameEn: string; instructions: string };

export type PackConfig = {
  key: string;
  /** "draft" until a clinician has reviewed the services and templates (PLAN §13). */
  status: "reviewed" | "draft";
  services: SeedService[];
  widgets: WidgetKey[];
  /** Form templates (src/features/forms/templates.ts) this pack offers on the patient record. */
  forms: string[];
  /** Measurement keys (src/features/measurements/catalog.ts) tracked and charted for this pack; the first is the key one. */
  measurements: string[];
  summary: SummaryKind;
  /** Exercise library seed (physio). */
  exercises?: SeedExercise[];
};
