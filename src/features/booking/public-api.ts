import { getEnv } from "@/server/env";
import { parseHost } from "@/lib/host";
import { loadPublicClinic, type PublicClinic } from "./service";

/** The clinic a public request is for, from its Host header; null when there is none or it takes no bookings. */
export async function clinicOf(req: Request): Promise<PublicClinic | null> {
  const target = parseHost(req.headers.get("host"), getEnv().APP_BASE_DOMAIN);
  if (target.kind !== "clinic") return null;
  const branch = new URL(req.url).searchParams.get("branch");
  return loadPublicClinic(target.slug, undefined, branch);
}

/** State-changing public calls must come from our own pages: an Origin header, when sent, has to match the Host. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

export const noStore = { "Cache-Control": "private, no-store" };

export function reply(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStore });
}
