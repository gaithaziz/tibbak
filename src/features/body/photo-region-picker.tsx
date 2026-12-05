"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { UploadButton } from "@/features/clinical/upload-button";
import type { PhotoArea } from "./regions";

const segBtn = (on: boolean) =>
  `rounded-chip px-3 py-1.5 ${on ? "bg-surface font-medium ring-1 ring-line-strong" : "text-muted hover:text-ink"}`;

/**
 * Area (this specialty's short list) → side for a paired area (right/left) → upload. The photo is filed under the
 * final key, e.g. `knee_r`, so before/after compares the same side.
 */
export function PhotoRegionPicker({
  patientId,
  label,
  areas,
}: {
  patientId: string;
  label: string;
  /** photoAreasFor the clinic's specialty. */
  areas: PhotoArea[];
}) {
  const t = useTranslations("Body");
  const [choice, setChoice] = useState("");
  const [side, setSide] = useState<"r" | "l">("r");
  const area = areas.find((a) => ("key" in a ? a.key : a.pair) === choice);
  const region = !area ? null : "key" in area ? area.key : `${area.pair}_${side}`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label={t("photos.region")}
        value={choice}
        onChange={(e) => setChoice(e.target.value)}
        className="rounded-button border border-line-strong bg-surface px-3 py-2"
      >
        <option value="">{t("photos.other")}</option>
        {areas.map((a) =>
          "key" in a ? (
            <option key={a.key} value={a.key}>
              {t(`regions.${a.key}`)}
            </option>
          ) : (
            <option key={a.pair} value={a.pair}>
              {t(`areas.${a.pair}`)}
            </option>
          ),
        )}
      </select>
      {area && "pair" in area && (
        <div
          role="group"
          aria-label={t("photos.side")}
          className="grid grid-cols-2 gap-1 rounded-control bg-surface-2 p-0.5 text-[14px]"
        >
          {(["r", "l"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={side === s}
              onClick={() => setSide(s)}
              className={segBtn(side === s)}
            >
              {t(s === "r" ? "photos.right" : "photos.left")}
            </button>
          ))}
        </div>
      )}
      <UploadButton
        patientId={patientId}
        kind="photo"
        region={region}
        label={label}
        className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover"
      />
    </div>
  );
}
