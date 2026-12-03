"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { chooseBranchAction } from "./actions";

/** Which branch this browser works in (only shown when the clinic has more than one). */
export function BranchSwitcher({
  branches,
  currentId,
  className = "",
}: {
  branches: { id: string; name: string }[];
  currentId: string | null;
  className?: string;
}) {
  const t = useTranslations("Branches");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={`flex items-center gap-2 text-[14px] ${className}`}>
      <span className="shrink-0 text-muted">{t("switcher")}</span>
      <select
        value={currentId ?? branches[0]?.id}
        disabled={pending}
        onChange={(e) => {
          const id = e.target.value;
          start(async () => {
            await chooseBranchAction(id);
            router.refresh();
          });
        }}
        className="h-9 min-w-0 flex-1 rounded-button border border-line-strong bg-surface px-2 text-[14px]"
      >
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}
