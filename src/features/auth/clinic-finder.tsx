"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** The root address has no clinic: staff type their clinic's code and go to <code>.<base>/login. */
export function ClinicFinder({ baseDomain, protocol }: { baseDomain: string; protocol: "http" | "https" }) {
  const t = useTranslations("App.find");
  const [error, setError] = useState(false);
  return (
    <form
      className="mt-6 flex w-full max-w-sm flex-col gap-2 text-start"
      onSubmit={(e) => {
        e.preventDefault();
        const slug = String(new FormData(e.currentTarget).get("slug") ?? "")
          .trim()
          .toLowerCase();
        if (!SLUG.test(slug)) return setError(true);
        // A different host (the clinic's own address), so a full navigation, not the app router.
        const target = new URL(`${protocol}://${slug}.${baseDomain}/login`);
        window.location.assign(target);
      }}
    >
      <label htmlFor="clinic-slug" className="text-[14px] font-medium">
        {t("label")}
      </label>
      <div className="flex gap-2">
        <input
          id="clinic-slug"
          name="slug"
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="smile"
          aria-describedby="clinic-slug-hint"
          className="min-w-0 flex-1 rounded-button border border-line-strong px-3 py-2 text-start focus:border-brand"
        />
        <button
          type="submit"
          className="min-h-11 rounded-button bg-brand px-5 font-medium text-white hover:bg-brand-hover"
        >
          {t("open")}
        </button>
      </div>
      <p id="clinic-slug-hint" className="text-[13px] text-muted">
        {t("hint")}
      </p>
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2">
          {t("invalid")}
        </p>
      )}
    </form>
  );
}
