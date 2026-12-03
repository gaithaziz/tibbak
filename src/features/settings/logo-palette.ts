/**
 * The clinic's own colours, read from its logo in the browser (Settings › Clinic). Pure, so it is tested on plain pixel
 * arrays; the caller draws the logo small (128×128 keeps thin lettering) and passes `getImageData().data`.
 *
 * Pixels are grouped into coarse buckets (3 bits per channel). Transparent, near-white, near-black and grey pixels are
 * ignored, since a logo's background and outline are rarely its colour. The biggest groups win, and a colour too close
 * to one already chosen is skipped so the swatches differ; groups under 4% (anti-aliased edges) are dropped. When a
 * logo has no colour at all (black on white), its darkest grey is offered instead.
 */
export function paletteFromPixels(data: ArrayLike<number>, max = 4): string[] {
  type Bucket = { n: number; r: number; g: number; b: number };
  const colourful = new Map<number, Bucket>();
  const greys = new Map<number, Bucket>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const hi = Math.max(r, g, b);
    const lo = Math.min(r, g, b);
    if (lo > 235) continue; // white background
    const target = hi - lo < 40 ? greys : colourful;
    if (target === colourful && hi < 30) continue; // black outline
    // 8 levels per channel: coarse enough that thin, anti-aliased lettering still adds up to one colour.
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bucket = target.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bucket.n += 1;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    target.set(key, bucket);
  }
  const pick = (buckets: Map<number, Bucket>) => {
    const chosen: [number, number, number][] = [];
    // Tiny groups are the soft edges where a colour blends into the background, not colours of their own.
    const total = [...buckets.values()].reduce((sum, b) => sum + b.n, 0);
    const sorted = [...buckets.values()].filter((b) => b.n >= total * 0.04).sort((x, y) => y.n - x.n);
    for (const bk of sorted) {
      const rgb: [number, number, number] = [bk.r / bk.n, bk.g / bk.n, bk.b / bk.n].map(Math.round) as [
        number,
        number,
        number,
      ];
      if (chosen.some((c) => Math.hypot(c[0] - rgb[0], c[1] - rgb[1], c[2] - rgb[2]) < 60)) continue;
      chosen.push(rgb);
      if (chosen.length === max) break;
    }
    return chosen;
  };
  let rgbs = pick(colourful);
  if (rgbs.length === 0) {
    // No colour: offer the darkest grey of the logo (light greys make poor buttons).
    rgbs = pick(greys)
      .sort((x, y) => x[0] + x[1] + x[2] - (y[0] + y[1] + y[2]))
      .slice(0, 1);
  }
  return rgbs.map((c) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase());
}

/** Draws an image small and reads its palette. Browser only. */
export function paletteFromImage(image: CanvasImageSource, max = 4): string[] {
  const side = 128;
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(image, 0, 0, side, side);
  return paletteFromPixels(ctx.getImageData(0, 0, side, side).data, max);
}
