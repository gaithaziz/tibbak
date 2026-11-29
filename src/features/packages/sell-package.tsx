"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { sellPackageAction } from "./actions";

const input = "w-full rounded-button border border-line-strong bg-surface px-3 py-2 focus:border-brand";

export function SellPackage({
  patientId,
  services,
}: {
  patientId: string;
  services: { id: string; name: string; priceFils: number }[];
}) {
  const t = useTranslations("Packages");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [serviceId, setServiceId] = useState(services[0].id);
  const [sessions, setSessions] = useState(8);
  const [price, setPrice] = useState(String((services[0].priceFils * 8) / 1000));
  const [days, setDays] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function suggest(id: string, n: number) {
    const s = services.find((x) => x.id === id);
    if (s) setPrice(String((s.priceFils * n) / 1000));
  }
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-[14px] text-brand hover:underline"
      >
        {t("sell")}
      </button>
    );
  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-card border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await sellPackageAction({
            patientId,
            serviceId,
            sessions,
            price,
            validDays: days ? Number(days) : null,
          });
          if (res.ok) {
            setOpen(false);
            router.refresh();
          } else setError(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.unknown"));
        });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-medium">{t("service")}</span>
        <select
          value={serviceId}
          onChange={(e) => {
            setServiceId(e.target.value);
            suggest(e.target.value, sessions);
          }}
          className={input}
        >
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("sessions")}</span>
          <input
            type="number"
            min={1}
            max={100}
            dir="ltr"
            value={sessions}
            onChange={(e) => {
              const n = Number(e.target.value);
              setSessions(n);
              suggest(serviceId, n);
            }}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("price")}</span>
          <input
            required
            inputMode="decimal"
            dir="ltr"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("validDays")}</span>
          <input
            type="number"
            min={1}
            dir="ltr"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className={input}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
        >
          {t("confirm")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
        >
          {t("cancel")}
        </button>
      </div>
      <p className="text-[13px] text-muted">{t("invoiceNote")}</p>
    </form>
  );
}
