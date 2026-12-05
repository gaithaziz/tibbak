import type { CSSProperties } from "react";

/**
 * A clinic's brand colour (docs/DESIGN.md › Brand colour): derive hover and tint in OKLCH, and make sure
 * white text on the brand colour reaches 4.5:1, darkening until it does. If that can't work, fall back to ink.
 */

export const INK = "#161616";
export const DEFAULT_BRAND = "#0F5E58";
const MIN_CONTRAST = 4.5;

type Rgb = [number, number, number];
type Lch = { l: number; c: number; h: number };

export function isHexColor(v: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(v);
}

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const toLinear = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function rgbToLch(rgb: Rgb): Lch {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

function lchToRgb({ l: L, c, h }: Lch): Rgb {
  const A = c * Math.cos(h);
  const B = c * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** WCAG contrast of white text on this colour. */
export function contrastWithWhite(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05);
}

export type Brand = { brand: string; hover: string; tint: string; adjusted: boolean; fellBack: boolean };

export function deriveBrand(input: string): Brand {
  const hex = isHexColor(input) ? input : DEFAULT_BRAND;
  let lch = rgbToLch(hexToRgb(hex));
  let adjusted = false;
  // Too grey to read as a brand colour, or too light to ever carry white text: ink.
  if (lch.c < 0.02 && lch.l > 0.5) return fallback();
  let brand = rgbToHex(lchToRgb(lch));
  while (contrastWithWhite(brand) < MIN_CONTRAST && lch.l > 0.25) {
    lch = { ...lch, l: lch.l - 0.01 };
    brand = rgbToHex(lchToRgb(lch));
    adjusted = true;
  }
  if (contrastWithWhite(brand) < MIN_CONTRAST) return fallback();
  const hover = rgbToHex(lchToRgb({ ...lch, l: Math.max(0.2, lch.l - 0.07) }));
  const tint = rgbToHex(lchToRgb({ l: 0.96, c: Math.min(lch.c, 0.012), h: lch.h }));
  return { brand, hover, tint, adjusted, fellBack: false };
}

function fallback(): Brand {
  return { brand: INK, hover: "#000000", tint: "#f3f2ef", adjusted: true, fellBack: true };
}

/** Inline style that sets the clinic's brand variables on a wrapper. */
export function brandStyle(color: string): CSSProperties {
  const b = deriveBrand(color);
  // A colour too grey for a brand uses the neutral solid, which stays visible in dark mode (ink would vanish).
  if (b.fellBack)
    return {
      "--brand": "var(--solid)",
      "--brand-hover": "var(--solid-hover)",
      "--brand-tint": "var(--surface-2)",
    } as CSSProperties;
  return { "--brand": b.brand, "--brand-hover": b.hover, "--brand-tint": b.tint } as CSSProperties;
}
