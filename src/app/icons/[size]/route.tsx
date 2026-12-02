import { brandIcon } from "@/lib/brand-icon";

const SIZES: Record<string, { px: number; maskable: boolean }> = {
  "192": { px: 192, maskable: false },
  "512": { px: 512, maskable: false },
  maskable: { px: 512, maskable: true },
};

/** The installable app's icons (manifest.ts): the TebbDesk mark on white; the maskable one keeps clear of the edges. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const spec = SIZES[(await params).size];
  if (!spec) return new Response(null, { status: 404 });
  return brandIcon(spec.px, { maskable: spec.maskable, rounded: !spec.maskable });
}
