/** The clinic's mark: its logo when it has one, otherwise the first letter of its name on the brand colour. */
export function ClinicMark({
  slug,
  logoKey,
  nameAr,
  size = 36,
  className = "",
}: {
  slug: string;
  logoKey: string | null;
  nameAr: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  if (logoKey) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/logo/${slug}?v=${encodeURIComponent(logoKey.split("/").pop() ?? "")}`}
        alt=""
        style={style}
        className={`shrink-0 rounded-control bg-surface object-contain ${className}`}
      />
    );
  }
  return (
    <span
      style={style}
      className={`inline-flex shrink-0 items-center justify-center rounded-control bg-brand text-[17px] font-semibold text-white ${className}`}
    >
      {nameAr.replace(/^عيادة\s+/, "").charAt(0)}
    </span>
  );
}
