import type { MetadataRoute } from "next";

/** Makes the staff app installable. It stores no patient data offline; see public/sw.js. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "طبّ ديسك · TebbDesk",
    short_name: "طبّ ديسك",
    description: "إدارة العيادة: المرضى والمواعيد والمالية",
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f9f8f6",
    theme_color: "#0f5e58",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
