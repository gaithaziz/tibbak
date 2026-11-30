"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * Registers the offline-page service worker (production only) and, when the browser offers it, shows a small
 * «تثبيت التطبيق» button. Nothing about patients is ever stored by the worker.
 */
export function Pwa() {
  const t = useTranslations("Offline");
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!prompt) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        await prompt.prompt();
        await prompt.userChoice;
        setPrompt(null);
      }}
      className="rounded-control px-2 py-1 text-start text-[14px] text-brand hover:bg-surface-2"
    >
      {t("install")}
    </button>
  );
}
