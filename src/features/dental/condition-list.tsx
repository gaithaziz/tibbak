"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import type { ToothCondition } from "@/server/db/schema";
import { archiveConditionAction, saveConditionAction } from "./actions";
import { conditionName } from "./state";

export type ConditionDto = { id: string; preset: ToothCondition | null; name: string | null; colour: string };

const field = "rounded-button border border-line-strong bg-surface px-3 py-2 text-start focus:border-brand";
const swatch =
  "h-10 w-12 shrink-0 cursor-pointer rounded-button border border-line-strong bg-transparent p-1";

function Row({ c, onError }: { c: ConditionDto; onError: (msg: string) => void }) {
  const t = useTranslations("Dental");
  const router = useRouter();
  const shown = conditionName(c, (k) => t(`conditions.${k}`));
  const [name, setName] = useState(shown);
  const [colour, setColour] = useState(c.colour);
  const [pending, start] = useTransition();
  const changed = name.trim() !== shown || colour.toUpperCase() !== c.colour;
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <input
        type="color"
        aria-label={t("conditionColour", { name: shown })}
        value={colour}
        onChange={(e) => setColour(e.target.value.toUpperCase())}
        className={swatch}
      />
      <input
        aria-label={t("conditionName")}
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={`${field} min-w-0 flex-1`}
      />
      {changed && (
        <button
          type="button"
          disabled={pending || !name.trim()}
          onClick={() =>
            start(async () => {
              const res = await saveConditionAction({ id: c.id, name, colour });
              if (res.ok) router.refresh();
              else onError(t("errors.invalid"));
            })
          }
          className="rounded-button bg-brand px-3 py-2 text-[14px] font-medium text-white disabled:opacity-50"
        >
          {t("save")}
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await archiveConditionAction(c.id);
            if (res.ok) router.refresh();
            else onError(t("errors.invalid"));
          })
        }
        className="rounded-button px-3 py-2 text-[14px] text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50"
      >
        {t("remove")}
      </button>
    </li>
  );
}

/**
 * The clinic's tooth conditions, edited from the Teeth tab by the owner and doctors: rename, recolour, remove (old
 * findings keep the name and colour they were written with) and add new ones.
 */
export function ConditionList({
  conditions,
  onClose,
  onAdded,
}: {
  conditions: ConditionDto[];
  onClose: () => void;
  onAdded: (id: string) => void;
}) {
  const t = useTranslations("Dental");
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [colour, setColour] = useState("#10303F");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="conditions-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-lg rounded-dialog border border-line bg-surface p-0 shadow-[0_24px_60px_rgba(0,0,0,.18)] backdrop:bg-black/30 max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none"
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="conditions-title" className="text-[18px] font-semibold">
            {t("conditionsTitle")}
          </h2>
          <button
            type="button"
            aria-label={t("close")}
            onClick={onClose}
            className="rounded-control px-2 py-1 text-muted hover:bg-surface-2"
          >
            ×
          </button>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto px-6 py-4">
          <p className="text-[14px] text-muted">{t("conditionsHint")}</p>
          <ul className="divide-y divide-line-soft">
            {conditions.map((c) => (
              <Row key={`${c.id}:${c.name}:${c.colour}`} c={c} onError={setError} />
            ))}
          </ul>
          <form
            className="flex flex-col gap-2 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              start(async () => {
                const res = await saveConditionAction({ name, colour });
                if (res.ok && "id" in res) {
                  setName("");
                  onAdded(res.id);
                  router.refresh();
                } else setError(t("errors.invalid"));
              });
            }}
          >
            <span className="text-[14px] font-medium">{t("newCondition")}</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                aria-label={t("conditionColour", { name: name || t("newCondition") })}
                value={colour}
                onChange={(e) => setColour(e.target.value.toUpperCase())}
                className={swatch}
              />
              <input
                required
                maxLength={40}
                aria-label={t("conditionName")}
                placeholder={t("conditionExample")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`${field} min-w-0 flex-1`}
              />
              <button
                type="submit"
                disabled={pending || !name.trim()}
                className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {t("add")}
              </button>
            </div>
          </form>
          {error && (
            <p role="alert" className="text-[14px] text-red-text-2">
              {error}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
