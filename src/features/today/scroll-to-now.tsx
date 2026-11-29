"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A horizontally scrolling box that opens centred on the "now" marker inside it (`data-now`). Scrolls only
 * this box, never the page.
 */
export function ScrollToNow({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const now = el?.querySelector<HTMLElement>("[data-now]");
    if (!el || !now) return;
    const b = el.getBoundingClientRect();
    const n = now.getBoundingClientRect();
    el.scrollBy({ left: n.left + n.width / 2 - (b.left + b.width / 2) });
  }, []);
  return (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}
