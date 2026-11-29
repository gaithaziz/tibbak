import { eq } from "drizzle-orm";
import { isValidClinicSlug } from "@/lib/host";
import { db } from "@/server/db";
import { clinics } from "@/server/db/schema";
import { getObjectBytes, isStorageConfigured } from "@/server/storage";
import { sniffImage } from "@/features/settings/logo";

/** A clinic's logo, public like its name (it appears on the sign-in page). The URL carries the key, so it can be cached. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isValidClinicSlug(slug) || !isStorageConfigured()) return new Response(null, { status: 404 });
  const [clinic] = await db()
    .select({ key: clinics.logoKey })
    .from(clinics)
    .where(eq(clinics.slug, slug))
    .limit(1);
  if (!clinic?.key) return new Response(null, { status: 404 });
  const bytes = await getObjectBytes(clinic.key);
  const mime = bytes && sniffImage(bytes);
  if (!bytes || !mime) return new Response(null, { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
