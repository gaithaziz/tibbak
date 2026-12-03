"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { formatNumber } from "@/lib/format";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { ALLOWED_LEVELS, PERMISSION_KEYS, type Grant, type PermissionKey } from "@/server/permissions/matrix";
import { archiveRoleAction, createRoleAction, updateRoleAction } from "./actions";
import type { BaseRole, RoleRow } from "./service";

const input =
  "h-10 w-full rounded-button border border-line-strong bg-surface px-3 text-[15px] outline-none focus:border-brand focus:ring-4 focus:ring-brand/10";
const BASES: BaseRole[] = ["doctor", "receptionist", "accountant", "assistant"];

function useRun() {
  const t = useTranslations("RoleEditor.errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  function run(fn: () => Promise<{ ok: boolean } & Record<string, unknown>>) {
    setError(null);
    setDone(false);
    start(async () => {
      const res = await fn();
      if (res.ok) {
        setDone(true);
        router.refresh();
      } else {
        const code = typeof res.error === "string" ? res.error : "unknown";
        setError(t.has(code) ? t(code) : t("unknown"));
      }
    });
  }
  return { run, pending, error, done };
}

/** Create a role from one of the default roles. */
export function NewRoleForm() {
  const t = useTranslations("RoleEditor");
  const tr = useTranslations("Roles");
  const { run, pending, error } = useRun();
  const [f, setF] = useState({ nameAr: "", nameEn: "", baseRole: "receptionist" as BaseRole });
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const res = await createRoleAction(f);
          if (res.ok) setF({ nameAr: "", nameEn: "", baseRole: f.baseRole });
          return res;
        });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink-2">{t("nameAr")}</span>
        <input
          required
          value={f.nameAr}
          onChange={(e) => setF({ ...f, nameAr: e.target.value })}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink-2">{t("nameEn")}</span>
        <input
          dir="ltr"
          value={f.nameEn}
          onChange={(e) => setF({ ...f, nameEn: e.target.value })}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink-2">{t("base")}</span>
        <select
          value={f.baseRole}
          onChange={(e) => setF({ ...f, baseRole: e.target.value as BaseRole })}
          className={input}
        >
          {BASES.map((b) => (
            <option key={b} value={b}>
              {tr(b)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-button bg-brand px-4 text-[15px] font-medium text-white hover:bg-brand-hover disabled:opacity-60"
      >
        {t("create")}
      </button>
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2 sm:col-span-4">
          {error}
        </p>
      )}
    </form>
  );
}

type LevelChoice = "none" | Grant["level"];

/** One role: its names and a level for each permission (only the levels that permission allows). */
export function RoleCard({ role }: { role: RoleRow }) {
  const t = useTranslations("RoleEditor");
  const locale = useLocale() as Locale;
  const tr = useTranslations("Roles");
  const { run, pending, error, done } = useRun();
  const [nameAr, setNameAr] = useState(role.nameAr);
  const [nameEn, setNameEn] = useState(role.nameEn ?? "");
  const [grants, setGrants] = useState<Partial<Record<PermissionKey, Grant>>>(role.grants);

  function setLevel(key: PermissionKey, level: LevelChoice) {
    setGrants((g) => {
      const next = { ...g };
      if (level === "none") delete next[key];
      else if (level === "limit")
        next[key] = { level: "limit", maxPct: g[key]?.level === "limit" ? g[key].maxPct : 10 };
      else next[key] = { level } as Grant;
      return next;
    });
  }

  return (
    <section className="rounded-card border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-3 border-b border-line-soft px-5 py-3">
        <h3 className="text-[16px] font-semibold">{role.nameAr}</h3>
        <span className="text-[13px] text-muted">
          {t("fromBase", { base: tr(role.baseRole) })} ·{" "}
          {t("members", { n: formatNumber(role.members, locale) })}
        </span>
      </header>
      <form
        className="flex flex-col gap-5 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateRoleAction({ id: role.id, nameAr, nameEn: nameEn || null, grants }));
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-[14px] font-medium text-ink-2">{t("nameAr")}</span>
            <input required value={nameAr} onChange={(e) => setNameAr(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[14px] font-medium text-ink-2">{t("nameEn")}</span>
            <input dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} className={input} />
          </label>
        </div>
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-start text-[13px] text-muted">
              <th className="py-2 text-start font-normal">{t("permission")}</th>
              <th className="py-2 text-start font-normal">{t("access")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {PERMISSION_KEYS.map((key) => {
              const g = grants[key];
              const current: LevelChoice = g?.level ?? "none";
              return (
                <tr key={key}>
                  <td className="py-2.5 pe-4">
                    <span className="block">{t(`permissions.${key.replace(".", "_")}`)}</span>
                  </td>
                  <td className="py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={t(`permissions.${key.replace(".", "_")}`)}
                        value={current}
                        onChange={(e) => setLevel(key, e.target.value as LevelChoice)}
                        className="h-9 rounded-button border border-line-strong bg-surface px-2 text-[14px]"
                      >
                        <option value="none">{t("levels.none")}</option>
                        {ALLOWED_LEVELS[key].map((l) => (
                          <option key={l} value={l}>
                            {t(`levels.${l}`)}
                          </option>
                        ))}
                      </select>
                      {g?.level === "limit" && (
                        <label className="flex items-center gap-1.5 text-[13px] text-muted">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={g.maxPct}
                            onChange={(e) =>
                              setGrants((x) => ({
                                ...x,
                                [key]: {
                                  level: "limit",
                                  maxPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                },
                              }))
                            }
                            className="h-9 w-16 rounded-button border border-line-strong bg-surface px-2 text-[14px]"
                          />
                          %
                        </label>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-[13px] text-muted">{t("twoStepNote")}</p>
        {error && (
          <p role="alert" className="text-[14px] text-red-text-2">
            {error}
          </p>
        )}
        {done && !error && (
          <p role="status" className="text-[14px] text-good-text">
            {t("saved")}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={pending}
            className="h-10 rounded-button bg-brand px-4 text-[15px] font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {t("save")}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => archiveRoleAction(role.id))}
            className="h-10 rounded-button border border-line-strong px-4 text-[15px] hover:bg-surface-3 disabled:opacity-60"
          >
            {t("archive")}
          </button>
        </div>
      </form>
    </section>
  );
}
