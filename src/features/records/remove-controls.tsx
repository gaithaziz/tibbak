"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { removeEntryAction, restoreEntryAction } from "./actions";
import type { RemovableKind } from "./removal";

const quiet =
  "rounded-button px-2.5 py-1.5 text-[14px] text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50";

function useMessage() {
  const t = useTranslations("Records");
  return (error: string | undefined) =>
    t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unknown");
}

/** «حذف»: asks for a reason inline, then removes the entry from the record (it stays in the database). */
export function RemoveEntryButton({ kind, id }: { kind: RemovableKind; id: string }) {
  const t = useTranslations("Records");
  const message = useMessage();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className={quiet}>
        {t("remove")}
      </button>
    );
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2 rounded-card bg-red-bg/60 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await removeEntryAction({ kind, id, reason });
          if (res.ok) router.refresh();
          else setError(message(res.error));
        });
      }}
    >
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px]">
        <span className="text-red-text">{t("why")}</span>
        <input
          required
          autoFocus
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("example")}
          className="rounded-button border border-line-strong bg-surface px-3 py-2 text-[14px] text-ink"
        />
      </label>
      <button
        type="submit"
        disabled={pending || !reason.trim()}
        className="self-end rounded-button bg-red-text px-3 py-2 text-[14px] font-medium text-white disabled:opacity-50"
      >
        {t("confirm")}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={`${quiet} self-end`}>
        {t("cancel")}
      </button>
      <p className="w-full text-[13px] text-muted">{t("kept")}</p>
      {error && (
        <p role="alert" className="w-full text-[13px] text-red-text-2">
          {error}
        </p>
      )}
    </form>
  );
}

/** «استعادة» in the owner's removed list. */
export function RestoreEntryButton({ kind, id }: { kind: RemovableKind; id: string }) {
  const t = useTranslations("Records");
  const message = useMessage();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await restoreEntryAction({ kind, id });
            if (res.ok) router.refresh();
            else setError(message(res.error));
          })
        }
        className="rounded-button border border-line-strong px-3 py-1.5 text-[14px] font-medium hover:bg-surface-2 disabled:opacity-50"
      >
        {t("restore")}
      </button>
      {error && (
        <span role="alert" className="text-[13px] text-red-text-2">
          {error}
        </span>
      )}
    </span>
  );
}
