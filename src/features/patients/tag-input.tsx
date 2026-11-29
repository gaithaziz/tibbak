"use client";

import { useState, type KeyboardEvent } from "react";

/** Free-text tags: Enter or a comma adds one, Backspace on an empty field removes the last. */
export function TagInput({
  label,
  value,
  onChange,
  removeLabel,
}: {
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  removeLabel: string;
}) {
  const [draft, setDraft] = useState("");

  function commit() {
    const tag = draft.trim().replace(/[,،]$/, "").trim();
    setDraft("");
    if (tag && !value.includes(tag)) onChange([...value, tag]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === "," || event.key === "،") {
      event.preventDefault();
      commit();
    } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[14px] font-medium">{label}</span>
      <span className="flex flex-wrap items-center gap-1.5 rounded-button border border-line-strong px-2.5 py-2 focus-within:border-brand">
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-chip bg-surface-2 px-2 py-0.5 text-[14px]"
          >
            {tag}
            <button
              type="button"
              data-compact
              aria-label={`${removeLabel} ${tag}`}
              onClick={() => onChange(value.filter((t) => t !== tag))}
              className="text-muted hover:text-ink"
            >
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={commit}
          className="min-w-24 flex-1 bg-transparent py-0.5 outline-none"
        />
      </span>
    </label>
  );
}
