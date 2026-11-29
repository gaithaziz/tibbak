import type { Locale } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import type { Point } from "./service";

const W = 320;
const H = 110;
const PAD = { l: 8, r: 8, t: 10, b: 10 };

/** A small line chart of one series over time: points joined by a line, the last point emphasised. */
export function LineChart({ points, label, locale }: { points: Point[]; label: string; locale: Locale }) {
  if (points.length === 0) return null;
  const t0 = Date.parse(points[0].date);
  const t1 = Date.parse(points[points.length - 1].date);
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (d: string) =>
    t1 === t0 ? W / 2 : PAD.l + ((Date.parse(d) - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / span) * (H - PAD.t - PAD.b);
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const desc = `${label}: ${formatDate(new Date(`${first.date}T12:00:00Z`), locale)} ${first.value} → ${formatDate(new Date(`${last.date}T12:00:00Z`), locale)} ${last.value}`;
  return (
    // The time axis always runs left to right, like numbers, in both languages.
    <div dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={desc} className="h-28 w-full">
        <path d={`M${PAD.l},${H - PAD.b} H${W - PAD.r}`} stroke="var(--line)" strokeWidth="1" fill="none" />
        {points.length > 1 && (
          <path
            d={path}
            stroke="var(--brand)"
            strokeWidth="2"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {points.map((p, i) => (
          <circle
            key={`${p.date}-${i}`}
            cx={x(p.date)}
            cy={y(p.value)}
            r={i === points.length - 1 ? 4.5 : 3}
            fill={i === points.length - 1 ? "var(--brand)" : "var(--surface)"}
            stroke="var(--brand)"
            strokeWidth="2"
          />
        ))}
      </svg>
    </div>
  );
}
