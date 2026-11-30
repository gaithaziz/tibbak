/** CSV for spreadsheets: UTF-8 with a BOM (so Excel shows Arabic), CRLF lines, and cells that can never be read as formulas. */

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const raw = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = [
    columns.map(csvCell).join(","),
    ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(",")),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}
