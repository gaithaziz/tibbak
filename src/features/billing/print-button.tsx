"use client";

/** Opens the browser's print dialog; the shell and buttons are hidden in print (print: classes). */
export function PrintButton({ label, className }: { label: string; className: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      {label}
    </button>
  );
}
