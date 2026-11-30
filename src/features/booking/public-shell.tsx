import type { CSSProperties, ReactNode } from "react";
import { getLocale } from "next-intl/server";
import { ClinicMark } from "@/features/settings/clinic-mark";
import { brandStyle } from "@/lib/brand";
import type { PublicClinic } from "./service";

/** The clinic's own colours and name around the public booking pages. No staff navigation, no sign-in. */
export async function PublicShell({ clinic, children }: { clinic: PublicClinic; children: ReactNode }) {
  const locale = await getLocale();
  const name = locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr;
  return (
    <div className="min-h-screen bg-surface-3" style={brandStyle(clinic.brandColor) as CSSProperties}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-xl items-center gap-3 px-4 py-4">
          <ClinicMark slug={clinic.slug} logoKey={clinic.logoKey} nameAr={clinic.nameAr} size={40} />
          <div className="min-w-0">
            <h1 className="truncate text-[18px] font-semibold leading-tight">{name}</h1>
            {clinic.address && <p className="truncate text-[14px] text-muted">{clinic.address}</p>}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}
