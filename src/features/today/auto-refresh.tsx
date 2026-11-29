"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

/** Keeps waiting minutes and the now-line current: refresh the server data once a minute while visible. */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const handle = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(handle);
  }, [router, seconds]);
  return null;
}
