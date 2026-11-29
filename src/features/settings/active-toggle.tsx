"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { setServiceActiveAction } from "./actions";

export function ActiveToggle({ id, active }: { id: string; active: boolean }) {
  const t = useTranslations("Settings.services");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await setServiceActiveAction({ id, active: !active });
          router.refresh();
        })
      }
      className="rounded-control px-2.5 py-1 text-[14px] text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-60"
    >
      {active ? t("deactivate") : t("activate")}
    </button>
  );
}
