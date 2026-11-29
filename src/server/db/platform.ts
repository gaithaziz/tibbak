import { getEnv } from "@/server/env";
import { createDb, type Db } from "./index";

let platform: Db | undefined;

/**
 * The super-admin's connection (role platform_admin). Import it only from src/features/admin: clinic pages
 * and actions always use db()/withTenant() as app_user. Throws when the deployment has no platform URL.
 */
export function platformDb(): Db {
  const url = getEnv().DATABASE_URL_PLATFORM;
  if (!url) throw new Error("DATABASE_URL_PLATFORM is not set");
  platform ??= createDb(url, { max: 3 });
  return platform;
}

export function isPlatformConfigured(): boolean {
  return Boolean(getEnv().DATABASE_URL_PLATFORM);
}
