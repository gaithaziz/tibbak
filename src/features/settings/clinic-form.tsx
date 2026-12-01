"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { brandStyle, contrastWithWhite, deriveBrand } from "@/lib/brand";
import { removeLogoAction, saveIdentityAction, uploadLogoAction } from "./clinic-actions";
import { ClinicMark } from "./clinic-mark";

type Initial = {
  slug: string;
  logoKey: string | null;
  nameAr: string;
  nameEn: string | null;
  brandColor: string;
  address: string | null;
  mapUrl: string | null;
  phone: string | null;
  bookingEnabled: boolean;
};

const PRESETS = ["#0F5E58", "#1F5FBF", "#7A3FA0", "#B5483A", "#A66A00", "#3B4A57"];
const field = "w-full rounded-button border border-line-strong bg-surface px-3 py-2 focus:border-brand";

const LOGO_SIDE = 256;

/** Shrinks the picked image in the browser to a small PNG (keeps transparency), so uploads stay tiny. */
async function shrinkLogo(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LOGO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("encode");
  return new File([blob], "logo.png", { type: "image/png" });
}

function LogoPicker({ slug, logoKey, nameAr }: { slug: string; logoKey: string | null; nameAr: string }) {
  const t = useTranslations("Settings.clinic.logo");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setError(t("errors.bad_type"));
      const body = new FormData();
      body.set("logo", await shrinkLogo(file));
      const res = await uploadLogoAction(body);
      if (res.ok) router.refresh();
      else setError(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.unknown"));
    } catch {
      setError(t("errors.unknown"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <span className="text-[14px] font-medium">{t("label")}</span>
      <div className="flex flex-wrap items-center gap-3">
        <ClinicMark slug={slug} logoKey={logoKey} nameAr={nameAr} size={56} className="border border-line" />
        <label className="cursor-pointer rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2">
          {busy ? t("uploading") : logoKey ? t("replace") : t("upload")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {logoKey && (
          <button
            type="button"
            disabled={busy}
            className="text-[14px] text-red-text-2 hover:underline"
            onClick={async () => {
              setBusy(true);
              await removeLogoAction();
              setBusy(false);
              router.refresh();
            }}
          >
            {t("remove")}
          </button>
        )}
      </div>
      <p className="text-[13px] text-muted">{t("hint")}</p>
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2">
          {error}
        </p>
      )}
    </div>
  );
}

export function ClinicForm({ initial }: { initial: Initial }) {
  const t = useTranslations("Settings.clinic");
  const locale = useLocale();
  const ratio = (hex: string) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-JO" : "en", {
      maximumFractionDigits: 1,
      minimumFractionDigits: 1,
    }).format(contrastWithWhite(hex));
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [f, setF] = useState({
    nameAr: initial.nameAr,
    nameEn: initial.nameEn ?? "",
    brandColor: initial.brandColor,
    address: initial.address ?? "",
    mapUrl: initial.mapUrl ?? "",
    phone: initial.phone ?? "",
    bookingEnabled: initial.bookingEnabled,
  });
  const set = (k: keyof typeof f, v: string | boolean) => {
    setSaved(false);
    setF((p) => ({ ...p, [k]: v }));
  };
  const derived = deriveBrand(f.brandColor);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await saveIdentityAction({
            ...f,
            nameEn: f.nameEn || null,
            address: f.address || null,
            mapUrl: f.mapUrl || null,
            phone: f.phone || null,
          });
          if (res.ok) {
            setSaved(true);
            router.refresh();
          } else {
            setError(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.invalid"));
          }
        });
      }}
    >
      <section className="grid gap-4 sm:grid-cols-2">
        <h2 className="text-[16px] font-semibold sm:col-span-2">{t("identity")}</h2>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("nameAr")}</span>
          <input
            required
            value={f.nameAr}
            onChange={(e) => set("nameAr", e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("nameEn")}</span>
          <input
            dir="ltr"
            value={f.nameEn}
            onChange={(e) => set("nameEn", e.target.value)}
            className={field}
          />
        </label>
        <LogoPicker slug={initial.slug} logoKey={initial.logoKey} nameAr={f.nameAr} />
        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-[14px] font-medium">{t("color")}</span>
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={f.brandColor.toLowerCase() === c.toLowerCase()}
                onClick={() => set("brandColor", c)}
                style={{ backgroundColor: c }}
                className="size-11 shrink-0 rounded-full ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-ink"
              />
            ))}
            <input
              type="color"
              aria-label={t("color")}
              value={f.brandColor}
              onChange={(e) => set("brandColor", e.target.value)}
              className="size-11 shrink-0 cursor-pointer rounded-full border border-line bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0"
            />
          </div>
          <p className="text-[13px] text-muted">
            {derived.fellBack
              ? t("colorFallback")
              : derived.adjusted
                ? t("colorDarkened", { ratio: ratio(derived.brand) })
                : t("colorOk", { ratio: ratio(derived.brand) })}
          </p>
          <div
            style={brandStyle(f.brandColor)}
            className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-brand-tint p-4"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-control bg-brand text-[17px] font-semibold text-white">
              {f.nameAr.replace(/^عيادة\s+/, "").charAt(0) || "ط"}
            </span>
            <span className="font-medium">{f.nameAr}</span>
            <span className="ms-auto rounded-button bg-brand px-4 py-2 font-medium text-white">
              {t("preview")}
            </span>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <h2 className="text-[16px] font-semibold sm:col-span-2">{t("branch")}</h2>
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-[14px] font-medium">{t("address")}</span>
          <input value={f.address} onChange={(e) => set("address", e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("phone")}</span>
          <input
            inputMode="tel"
            dir="ltr"
            value={f.phone}
            onChange={(e) => set("phone", e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("mapUrl")}</span>
          <input
            dir="ltr"
            placeholder="https://"
            value={f.mapUrl}
            onChange={(e) => set("mapUrl", e.target.value)}
            className={field}
          />
        </label>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[16px] font-semibold">{t("booking")}</h2>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={f.bookingEnabled}
            onChange={(e) => set("bookingEnabled", e.target.checked)}
          />
          <span>{t("bookingOn")}</span>
        </label>
        <p className="text-[13px] text-muted">{t("bookingHint")}</p>
      </section>

      {error && (
        <p role="alert" className="text-[14px] text-red-text-2">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-button bg-brand px-5 py-2 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
        >
          {t("save")}
        </button>
        {saved && (
          <span role="status" className="text-[14px] text-good-text">
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
