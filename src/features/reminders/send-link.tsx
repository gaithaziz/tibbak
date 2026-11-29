"use client";

import { useRouter } from "@/i18n/navigation";
import { markSentManualAction } from "./actions";

/** Opens the pre-filled wa.me chat, and records the reminder as sent. WhatsApp green (docs/DESIGN.md). */
export function SendLink({
  id,
  href,
  label,
  className,
}: {
  id: string;
  href: string;
  label: string;
  className: string;
}) {
  const router = useRouter();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={() => {
        void markSentManualAction(id).then(() => router.refresh());
      }}
    >
      {label}
    </a>
  );
}
