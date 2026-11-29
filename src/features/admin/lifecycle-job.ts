import { isPlatformConfigured, platformDb } from "@/server/db/platform";
import { runLifecycle } from "./service";

/** The daily lifecycle pass (trial → active → past due → read-only → suspended), on the platform connection. */
export async function runClinicLifecycle(): Promise<number> {
  if (!isPlatformConfigured()) return 0;
  return runLifecycle(platformDb());
}
