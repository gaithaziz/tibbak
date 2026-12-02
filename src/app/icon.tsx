import { brandIcon } from "@/lib/brand-icon";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

/** The browser-tab icon (Next adds the <link rel="icon"> from this file). */
export default function Icon() {
  return brandIcon(512, { rounded: true });
}
