"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

/**
 * The clinic's public booking link, for every staff member to copy or open (reception sends it to patients on
 * WhatsApp). Shown in the staff sidebar while online booking is on; the full settings stay in Settings › Online booking.
 */
export function BookingLink({ link, className = "" }: { link: string; className?: string }) {
  const t = useTranslations("Shell.bookingLink");
  const [copied, setCopied] = useState(false);
  return (
    <div className={`rounded-control border border-line bg-surface-2 p-3 ${className}`}>
      <p className="text-[13px] font-medium text-ink">{t("title")}</p>
      <p dir="ltr" className="num mt-0.5 truncate text-start text-[12px] text-muted" title={link}>
        {link.replace(/^https?:\/\//, "")}
      </p>
      <div className="mt-2 flex items-center gap-3 text-[13px]">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              // Clipboard blocked (old browser or no permission): opening the link still works.
            }
          }}
          className="font-medium text-brand hover:underline"
        >
          {copied ? t("copied") : t("copy")}
        </button>
        <span role="status" className="sr-only">
          {copied ? t("copied") : ""}
        </span>
        <a href={link} target="_blank" rel="noopener" className="text-ink-2 hover:text-ink hover:underline">
          {t("open")}
        </a>
      </div>
    </div>
  );
}
