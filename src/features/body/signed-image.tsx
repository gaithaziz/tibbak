"use client";

import { useEffect, useState } from "react";
import { downloadUrlAction } from "@/features/clinical/actions";

/** Loads one photo through a short-lived signed URL (permission check and an audit row per view). */
export function SignedImage({ fileId, alt, className }: { fileId: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    downloadUrlAction(fileId).then((res) => {
      if (live && res.ok && "url" in res) setUrl(res.url);
    });
    return () => {
      live = false;
    };
  }, [fileId]);
  if (!url) return <div aria-hidden className={`animate-pulse bg-surface-2 ${className ?? ""}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}
