"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { THEME_KEY } from "@/lib/theme";

/**
 * Dark mode on or off (docs/DESIGN.md › Dark mode). The choice lives in this browser only (localStorage); with no
 * choice saved, the system setting applies and is followed live. The root layout's script applies it before paint.
 */
const listeners = new Set<() => void>();
const media = () => window.matchMedia("(prefers-color-scheme: dark)");
const notify = () => listeners.forEach((fn) => fn());

function saved(): string | null {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

function apply(theme: "dark" | "light") {
  document.documentElement.dataset.theme = theme;
  notify();
}

// The system setting changed: follow it unless the person chose a theme here.
function onSystemChange(e: MediaQueryListEvent) {
  if (!saved()) apply(e.matches ? "dark" : "light");
}

function subscribe(fn: () => void) {
  if (listeners.size === 0) media().addEventListener("change", onSystemChange);
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) media().removeEventListener("change", onSystemChange);
  };
}

const isDark = () => document.documentElement.dataset.theme === "dark";

function choose(theme: "dark" | "light") {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
  apply(theme);
}

export function ThemeToggle({
  label,
  className,
  icon,
}: {
  label: string;
  className?: string;
  icon?: ReactNode;
}) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return (
    <button
      type="button"
      aria-pressed={dark}
      onClick={() => choose(dark ? "light" : "dark")}
      className={className}
    >
      {icon}
      {label}
    </button>
  );
}
