import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

const MARK_ASPECT = 320 / 213;

/**
 * The app icon: TebbDesk's folder mark on white, used for the browser tab, the home-screen icon and the installable
 * app (src/app/icon.tsx, apple-icon.tsx, icons/[size]). `maskable` keeps the artwork inside the central 60% because
 * the OS crops the edges of a maskable icon.
 */
export async function brandIcon(px: number, opts: { maskable?: boolean; rounded?: boolean } = {}) {
  const png = await readFile(join(process.cwd(), "public", "brand", "mark.png"));
  const src = `data:image/png;base64,${png.toString("base64")}`;
  const width = Math.round(px * (opts.maskable ? 0.5 : 0.7));
  const height = Math.round(width / MARK_ASPECT);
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
      <img src={src} width={width} height={height} alt="" />
    </div>,
    { width: px, height: px, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
