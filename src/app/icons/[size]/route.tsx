import { ImageResponse } from "next/og";

const SIZES: Record<string, { px: number; maskable: boolean }> = {
  "192": { px: 192, maskable: false },
  "512": { px: 512, maskable: false },
  maskable: { px: 512, maskable: true },
};

/** The app icon: the brand's green with a white cross. Drawn with shapes only (no text, so no font to load). */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const spec = SIZES[(await params).size];
  if (!spec) return new Response(null, { status: 404 });
  const { px, maskable } = spec;
  // A maskable icon keeps its artwork inside the central 80% (the OS crops the rest); the plain one is a rounded square.
  const art = Math.round(px * (maskable ? 0.4 : 0.5));
  const bar = Math.round(art * 0.3);
  return new ImageResponse(
    <div
      style={{
        width: px,
        height: px,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0f5e58",
        borderRadius: maskable ? 0 : Math.round(px * 0.22),
      }}
    >
      <div style={{ position: "relative", display: "flex", width: art, height: art }}>
        <div
          style={{
            position: "absolute",
            left: (art - bar) / 2,
            top: 0,
            width: bar,
            height: art,
            background: "#fff",
            borderRadius: bar / 4,
          }}
        />
        <div
          style={{
            position: "absolute",
            top: (art - bar) / 2,
            left: 0,
            height: bar,
            width: art,
            background: "#fff",
            borderRadius: bar / 4,
          }}
        />
      </div>
    </div>,
    { width: px, height: px, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
