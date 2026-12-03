"use client";

import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, type MouseEvent } from "react";

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

const noSubscribe = () => () => {};
const hasEyeDropper = () => typeof window !== "undefined" && "EyeDropper" in window;

const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** "#abc", "abc", "#AABBCC" or "aabbcc" → "#AABBCC"; anything else → null. */
export function normaliseHex(input: string): string | null {
  const v = input.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(v))
    return `#${v
      .split("")
      .map((c) => c + c)
      .join("")}`.toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(v)) return `#${v}`.toUpperCase();
  return null;
}

/**
 * Ways to choose the clinic colour by hand (Settings › Clinic), next to the swatches: tap the logo to take the colour
 * under the finger, pick from anywhere on screen (the browser's eyedropper, Chrome and Edge only), the system colour
 * picker, or type a colour code from the clinic's brand guide.
 */
export function ColourTools({
  value,
  onPick,
  logoSrc,
}: {
  value: string;
  onPick: (hex: string) => void;
  /** The clinic's logo (same origin, so its pixels can be read). */
  logoSrc: string | null;
}) {
  const t = useTranslations("Settings.clinic.colourTools");
  const eyeDropper = useSyncExternalStore(noSubscribe, hasEyeDropper, () => false);
  const [typed, setTyped] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const shown = typed ?? value.toUpperCase();
  const typedInvalid = typed !== null && normaliseHex(typed) === null;

  const pick = (hex: string) => {
    setTyped(null);
    setNote(null);
    onPick(hex);
  };

  function sampleLogo(e: MouseEvent<HTMLImageElement>) {
    const img = e.currentTarget;
    const rect = img.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * img.naturalWidth);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data;
    if (a < 128 || Math.min(r, g, b) > 245) return setNote(t("nothingThere"));
    pick(toHex(r, g, b));
  }

  return (
    <div className="flex flex-col gap-3 rounded-control border border-line p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{t("code")}</span>
          <input
            dir="ltr"
            value={shown}
            maxLength={7}
            spellCheck={false}
            aria-invalid={typedInvalid || undefined}
            onChange={(e) => {
              setTyped(e.target.value);
              const hex = normaliseHex(e.target.value);
              if (hex) onPick(hex);
            }}
            onBlur={() => setTyped(null)}
            className="num h-11 w-32 rounded-button border border-line-strong px-3 font-mono uppercase focus:border-brand aria-invalid:border-red-text-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{t("system")}</span>
          <input
            type="color"
            value={value}
            onChange={(e) => pick(e.target.value.toUpperCase())}
            className="h-11 w-16 cursor-pointer rounded-button border border-line-strong bg-transparent p-1"
          />
        </label>
        {eyeDropper && (
          <button
            type="button"
            onClick={async () => {
              try {
                const result = await new (
                  window as unknown as { EyeDropper: EyeDropperCtor }
                ).EyeDropper().open();
                pick(result.sRGBHex.toUpperCase());
              } catch {
                // The person pressed Esc: nothing to do.
              }
            }}
            className="h-11 rounded-button border border-line-strong px-4 font-medium hover:bg-surface-2"
          >
            {t("eyedropper")}
          </button>
        )}
      </div>
      {typedInvalid && <p className="text-[13px] text-red-text-2">{t("codeInvalid")}</p>}
      {logoSrc && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">{t("fromLogo")}</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- read pixel by pixel, so the original file is needed */}
          <img
            src={logoSrc}
            alt={t("logoAlt")}
            onClick={sampleLogo}
            style={{
              backgroundImage:
                "repeating-conic-gradient(var(--color-surface-2) 0 25%, var(--color-surface) 0 50%)",
              backgroundSize: "12px 12px",
            }}
            className="h-auto w-40 cursor-crosshair rounded-control border border-line"
          />
        </div>
      )}
      {note && (
        <p role="status" className="text-[13px] text-muted">
          {note}
        </p>
      )}
    </div>
  );
}
