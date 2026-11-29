"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { downloadUrlAction } from "./actions";

/** Asks the server for a 5-minute signed URL (permission check + audit row) and opens it. */
export function OpenFileButton({
  fileId,
  className,
  label,
}: {
  fileId: string;
  className: string;
  label: string;
}) {
  const t = useTranslations("Clinical.upload");
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={className}
        onClick={async () => {
          setError(null);
          const res = await downloadUrlAction(fileId);
          if (res.ok && "url" in res) window.open(res.url, "_blank", "noopener,noreferrer");
          else setError(t(`errors.${res.ok ? "unknown" : res.error}`));
        }}
      >
        {label}
      </button>
      {error && (
        <span role="alert" className="text-[12px] text-red-text-2">
          {error}
        </span>
      )}
    </span>
  );
}
