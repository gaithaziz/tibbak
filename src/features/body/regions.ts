/**
 * Regions of the body chart. Coordinates are in a 100 × 184 box per view. In the front view the patient's right is on
 * the viewer's left (like the dental chart); in the back view it is on the viewer's right.
 */

export type Shape =
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number };
export type Region = { key: string; view: "front" | "back"; shape: Shape };

const rect = (x: number, y: number, w: number, h: number): Shape => ({ kind: "rect", x, y, w, h });
const mirror = (s: Shape): Shape =>
  s.kind === "rect" ? rect(100 - s.x - s.w, s.y, s.w, s.h) : { ...s, cx: 100 - s.cx };

/** A right/left pair; `rightOnViewerLeft` is true in the front view. */
function pair(base: string, view: "front" | "back", s: Shape, rightOnViewerLeft: boolean): Region[] {
  const onLeft = s;
  const onRight = mirror(s);
  return [
    { key: `${base}_r`, view, shape: rightOnViewerLeft ? onLeft : onRight },
    { key: `${base}_l`, view, shape: rightOnViewerLeft ? onRight : onLeft },
  ];
}

export const REGIONS: Region[] = [
  { key: "head", view: "front", shape: { kind: "ellipse", cx: 50, cy: 13, rx: 11, ry: 12 } },
  { key: "neck", view: "front", shape: rect(44, 25, 12, 8) },
  { key: "chest", view: "front", shape: rect(32, 34, 36, 22) },
  { key: "abdomen", view: "front", shape: rect(32, 57, 36, 22) },
  ...pair("shoulder", "front", rect(16, 34, 15, 10), true),
  ...pair("arm", "front", rect(16, 45, 12, 22), true),
  ...pair("forearm", "front", rect(14, 68, 11, 22), true),
  ...pair("hand", "front", rect(12, 91, 11, 12), true),
  ...pair("hip", "front", rect(32, 80, 17, 10), true),
  ...pair("thigh", "front", rect(32, 91, 17, 32), true),
  ...pair("knee", "front", rect(33, 124, 15, 12), true),
  ...pair("shin", "front", rect(34, 137, 13, 30), true),
  ...pair("foot", "front", rect(32, 168, 15, 12), true),

  { key: "head_back", view: "back", shape: { kind: "ellipse", cx: 50, cy: 13, rx: 11, ry: 12 } },
  { key: "neck_back", view: "back", shape: rect(44, 25, 12, 8) },
  { key: "upper_back", view: "back", shape: rect(32, 34, 36, 22) },
  { key: "lower_back", view: "back", shape: rect(32, 57, 36, 22) },
  { key: "glutes", view: "back", shape: rect(32, 80, 36, 12) },
  ...pair("shoulder_back", "back", rect(16, 34, 15, 10), false),
  ...pair("hamstring", "back", rect(32, 93, 17, 30), false),
  ...pair("calf", "back", rect(34, 125, 13, 40), false),
];

export const REGION_KEYS = REGIONS.map((r) => r.key);
export const isRegion = (k: string) => REGION_KEYS.includes(k);

/**
 * Follow-up photo areas, a short list per specialty instead of the whole body chart (a dentist never needs "left
 * calf"). An entry is one area, or a right/left pair the picker splits with a side switch, so before/after never
 * compares the wrong knee. Stored in `files.region`; pairs use the body-chart keys (`knee_r`).
 */
export type PhotoArea = { key: string } | { pair: string };

/** Photo-only areas (not on the body chart). */
export const PHOTO_ONLY_AREAS = [
  "face",
  "scalp",
  "nails",
  "profile_r",
  "profile_l",
  "posture_front",
  "posture_side",
  "posture_back",
  "dental_smile",
  "dental_front",
  "dental_right",
  "dental_left",
  "dental_upper",
  "dental_lower",
  "ear_r",
  "ear_l",
  "nose",
  "throat",
  "eye_r",
  "eye_l",
  "eyes_both",
] as const;

const one = (...keys: string[]): PhotoArea[] => keys.map((key) => ({ key }));
const two = (...bases: string[]): PhotoArea[] => bases.map((pair) => ({ pair }));

const PHOTO_AREAS: Record<string, PhotoArea[]> = {
  dental: one(
    "face",
    "dental_smile",
    "dental_front",
    "dental_right",
    "dental_left",
    "dental_upper",
    "dental_lower",
  ),
  dermatology: [
    ...one("face", "scalp", "neck", "chest", "abdomen", "upper_back", "lower_back"),
    ...two("arm", "hand", "thigh", "shin", "foot"),
    ...one("nails"),
  ],
  aesthetics: [
    ...one("face"),
    ...two("profile"),
    ...one("neck", "abdomen"),
    ...two("arm", "thigh"),
    ...one("glutes"),
  ],
  physio: [
    ...one("posture_front", "posture_side", "posture_back", "neck", "upper_back", "lower_back"),
    ...two("shoulder", "hand", "hip", "knee", "foot"),
  ],
  orthopedics: [
    ...one("neck", "upper_back", "lower_back"),
    ...two("shoulder", "arm", "forearm", "hand", "hip", "thigh", "knee", "shin", "foot"),
  ],
  ent: [...two("ear"), ...one("nose", "throat", "neck", "face")],
  ophthalmology: [...two("eye"), ...one("eyes_both", "face")],
  general: [
    ...one("face", "head", "neck", "chest", "abdomen", "upper_back", "lower_back"),
    ...two("arm", "hand", "thigh", "knee", "foot"),
  ],
};

/** The areas the photo picker offers for this specialty pack (general for any pack without its own list). */
export const photoAreasFor = (pack: string): PhotoArea[] => PHOTO_AREAS[pack] ?? PHOTO_AREAS.general;

/** Any area a photo may be filed under: a body-chart region or a photo-only area. */
export const isPhotoArea = (k: string) => isRegion(k) || (PHOTO_ONLY_AREAS as readonly string[]).includes(k);
