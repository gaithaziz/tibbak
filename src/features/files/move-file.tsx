"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { moveFileAction } from "./actions";

/** "Move to folder" for one file in the Files tab. Shown to anyone who may write the record. */
export function MoveFileSelect({
  fileId,
  current,
  folders,
}: {
  fileId: string;
  current: string;
  folders: { id: string; name: string; hidden: boolean }[];
}) {
  const t = useTranslations("Clinical.files");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  if (folders.filter((f) => !f.hidden).length < 2 && !folders.some((f) => f.hidden)) return null;
  return (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      <span className="sr-only">{t("moveTo")}</span>
      <select
        value={current}
        disabled={pending}
        aria-invalid={failed || undefined}
        onChange={(e) => {
          const folderId = e.target.value;
          setFailed(false);
          start(async () => {
            const res = await moveFileAction({ fileId, folderId });
            if (res.ok) router.refresh();
            else setFailed(true);
          });
        }}
        className="rounded-control border border-line bg-surface px-2 py-1.5 text-[13px] text-ink disabled:opacity-50"
      >
        {folders.map((f) => (
          <option key={f.id} value={f.id} disabled={f.hidden}>
            {f.name}
          </option>
        ))}
      </select>
      {failed && (
        <span role="alert" className="text-red-text-2">
          {t("moveFailed")}
        </span>
      )}
    </label>
  );
}
