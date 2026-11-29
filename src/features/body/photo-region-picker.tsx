"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { UploadButton } from "@/features/clinical/upload-button";
import { REGION_KEYS } from "./regions";

export function PhotoRegionPicker({ patientId, label }: { patientId: string; label: string }) {
  const t = useTranslations("Body");
  const [region, setRegion] = useState<string>("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label={t("photos.region")}
        value={region}
        onChange={(e) => setRegion(e.target.value)}
        className="rounded-button border border-line-strong bg-surface px-3 py-2"
      >
        <option value="">{t("photos.other")}</option>
        {REGION_KEYS.map((k) => (
          <option key={k} value={k}>
            {t(`regions.${k}`)}
          </option>
        ))}
      </select>
      <UploadButton
        patientId={patientId}
        kind="photo"
        region={region || null}
        label={label}
        className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover"
      />
    </div>
  );
}
