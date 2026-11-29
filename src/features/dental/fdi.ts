/** FDI two-digit tooth numbering: quadrant (1–4 permanent, 5–8 primary) then position from the midline. */

export const PERMANENT_UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28] as const;
export const PERMANENT_LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38] as const;
export const PRIMARY_UPPER = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65] as const;
export const PRIMARY_LOWER = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75] as const;

const VALID = new Set<number>([...PERMANENT_UPPER, ...PERMANENT_LOWER, ...PRIMARY_UPPER, ...PRIMARY_LOWER]);

export function isValidTooth(n: number): boolean {
  return VALID.has(n);
}

export const isPrimary = (n: number) => n >= 51;

export const SURFACES = ["m", "d", "o", "b", "l"] as const;
export type Surface = (typeof SURFACES)[number];
