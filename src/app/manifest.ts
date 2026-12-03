import type { MetadataRoute } from "next";
import { appIdentity } from "@/server/app-icon";

/** Makes the staff app installable. It stores no patient data offline; see public/sw.js. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // Per address: a clinic's installed app carries its own name, colour and logo (src/server/app-icon.tsx).
  const app = await appIdentity();
  return {
    name: app.name,
    short_name: app.shortName,
    description: "إدارة العيادة: المرضى والمواعيد والمالية",
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f9f8f6",
    theme_color: app.themeColor,
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
