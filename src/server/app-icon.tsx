import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { sniffImage } from "@/features/settings/logo";
import { deriveBrand } from "@/lib/brand";
import { getObjectBytes, isStorageConfigured } from "@/server/storage";
import { getCurrentClinic } from "@/server/tenant";

const MARK_ASPECT = 320 / 213;
const TEBB_THEME = "#10303f";

export type AppIdentity = {
  /** The installed app's name and short name. */
  name: string;
  shortName: string;
  themeColor: string;
  /** The image drawn on the icon, as a data URI, with its aspect ratio. */
  image: { src: string; aspect: number; isClinicLogo: boolean };
};

async function tebbdeskMark(): Promise<AppIdentity["image"]> {
  const png = await readFile(join(process.cwd(), "public", "brand", "mark.png"));
  return { src: `data:image/png;base64,${png.toString("base64")}`, aspect: MARK_ASPECT, isClinicLogo: false };
}

/** PNG width/height from the IHDR chunk; JPEG is drawn in a square box with object-fit contain. */
function pngAspect(bytes: Uint8Array): number | null {
  if (bytes.length < 24) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = v.getUint32(16);
  const h = v.getUint32(20);
  return w > 0 && h > 0 ? w / h : null;
}

/**
 * Who the installed app is for this address: on a clinic's address its name, colour and logo; on the admin and root
 * addresses (or a clinic without a logo, or with a WebP logo the renderer can't draw) TebbDesk's mark. The host decides,
 * never a parameter, so a clinic can only ever get its own logo.
 */
export async function appIdentity(): Promise<AppIdentity> {
  const clinic = await getCurrentClinic().catch(() => null);
  if (!clinic)
    return {
      name: "طبّ ديسك · TebbDesk",
      shortName: "طبّ ديسك",
      themeColor: TEBB_THEME,
      image: await tebbdeskMark(),
    };
  let image = await tebbdeskMark();
  if (clinic.logoKey && isStorageConfigured()) {
    const bytes = await getObjectBytes(clinic.logoKey).catch(() => null);
    const mime = bytes ? sniffImage(bytes) : null;
    if (bytes && (mime === "image/png" || mime === "image/jpeg")) {
      const aspect = (mime === "image/png" ? pngAspect(bytes) : null) ?? 1;
      image = {
        src: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`,
        aspect,
        isClinicLogo: true,
      };
    }
  }
  return {
    name: clinic.nameAr,
    shortName: clinic.nameAr.replace(/^عيادة\s+/, "").slice(0, 24),
    themeColor: deriveBrand(clinic.brandColor).brand,
    image,
  };
}

/**
 * The app icon for this address (browser tab, home screen, installed app): the clinic's logo or TebbDesk's mark,
 * centred on white. `maskable` keeps the artwork inside the central part the OS never crops.
 */
export async function appIcon(px: number, opts: { maskable?: boolean; rounded?: boolean } = {}) {
  const { image } = await appIdentity();
  const box = Math.round(px * (opts.maskable ? 0.56 : image.isClinicLogo ? 0.8 : 0.7));
  const width = image.aspect >= 1 ? box : Math.round(box * image.aspect);
  const height = image.aspect >= 1 ? Math.round(box / image.aspect) : box;
  return new ImageResponse(
    <div
      style={{
        width: px,
        height: px,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#ffffff",
        borderRadius: opts.rounded ? Math.round(px * 0.22) : 0,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG by ImageResponse, not shipped as HTML */}
      <img src={image.src} width={width} height={height} alt="" style={{ objectFit: "contain" }} />
    </div>,
    // Short cache: a new logo shows within the hour. Vary by host, since every clinic address gets its own icon.
    { width: px, height: px, headers: { "Cache-Control": "public, max-age=3600", Vary: "Host" } },
  );
}
