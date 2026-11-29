"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { addMeasurementAction } from "./actions";

export function AddMeasurement({
  patientId,
  options,
}: {
  patientId: string;
  options: { key: string; labelAr: string; labelEn: string; unit: string }[];
}) {
  const t = useTranslations("Progress");
  const locale = useLocale();
  const router = useRouter();
  const [key, setKey] = useState(options[0].key);
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const unit = options.find((o) => o.key === key)?.unit;
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await addMeasurementAction({ patientId, key, value: Number(value) });
          if (res.ok) {
            setValue("");
            router.refresh();
          } else setError(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.unknown"));
        });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-medium">{t("measurement")}</span>
        <select
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className="rounded-button border border-line-strong bg-surface px-3 py-2"
        >
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {locale === "en" ? o.labelEn : o.labelAr}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-medium">{t("value")}</span>
        <span className="flex items-center gap-2">
          <input
            required
            type="number"
            step="any"
            dir="ltr"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-28 rounded-button border border-line-strong bg-surface px-3 py-2"
          />
          <span className="text-[14px] text-muted">{unit}</span>
        </span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
      >
        {t("add")}
      </button>
      {error && (
        <span role="alert" className="text-[14px] text-red-text-2">
          {error}
        </span>
      )}
    </form>
  );
}
