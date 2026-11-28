import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { parseHost, type HostTarget } from "@/lib/host";
import { db } from "@/server/db";
import { clinics } from "@/server/db/schema";
import { getEnv } from "@/server/env";

/** The request's target from its Host header. Runtime API: call it inside a <Suspense> boundary. */
export async function getHostTarget(): Promise<HostTarget> {
  const host = (await headers()).get("host");
  return parseHost(host, getEnv().APP_BASE_DOMAIN);
}

/** The clinic for this request, or null when the host isn't a known clinic. */
export async function getCurrentClinic() {
  const target = await getHostTarget();
  if (target.kind !== "clinic") return null;
  const [clinic] = await db().select().from(clinics).where(eq(clinics.slug, target.slug)).limit(1);
  return clinic ?? null;
}
