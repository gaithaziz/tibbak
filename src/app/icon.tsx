import { appIcon } from "@/server/app-icon";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

/** The browser-tab icon: the clinic's logo on its address, TebbDesk's mark elsewhere (src/server/app-icon.tsx). */
export default function Icon() {
  return appIcon(512, { rounded: true });
}
