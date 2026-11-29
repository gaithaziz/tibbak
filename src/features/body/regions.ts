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
