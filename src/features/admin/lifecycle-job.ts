import { isPlatformConfigured, platformDb } from "@/server/db/platform";
import { runLifecycle } from "./service";

/** The daily lifecycle pass (active → past due → read-only → suspended, from the paid period; there is no trial), on the platform connection. */
export async function runClinicLifecycle(): Promise<number> {
  if (!isPlatformConfigured()) return 0;
  return runLifecycle(platformDb());
}
