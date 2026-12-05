/**
 * TebbDesk's own identity (the folder mark and the bilingual wordmark), as opposed to a clinic's logo
 * (features/settings/clinic-mark.tsx). The files live in public/brand/, cropped from the owner's originals in logo/.
 */

/** The folder mark alone. Square-ish (3:2), so give it a height; the width follows. */
export function BrandMark({ height = 32, className = "" }: { height?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small fixed file from public/; no optimisation needed
    <img
      src="/brand/mark.png"
      alt="TebbDesk"
      height={height}
      width={Math.round((height * 320) / 213)}
      className={`brand-ink ${className}`}
      style={{ height, width: "auto" }}
    />
  );
}

/** The mark with "TebbDesk" and «طبّ ديسك» beside it. */
export function BrandWordmark({ height = 40, className = "" }: { height?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small fixed file from public/; no optimisation needed
    <img
      src="/brand/tebbdesk.png"
      alt="TebbDesk · طبّ ديسك"
      height={height}
      width={Math.round((height * 900) / 236)}
      className={`brand-ink ${className}`}
      style={{ height, width: "auto" }}
    />
  );
}
