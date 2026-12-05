import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";

/**
 * Error reporting to Sentry (docs/ARCHITECTURE.md › Monitoring). Off unless SENTRY_DSN is set. Server side only, and
 * deliberately thin: no automatic request, console or breadcrumb capture, no tracing. Patient data must never reach
 * Sentry, and database errors carry query parameters in their messages, so an event keeps only the error TYPE, the
 * stack and a short context label: the message, request, user, breadcrumbs, extra data and host name are all removed.
 */
// Kept on the process, not the module: Next bundles instrumentation.ts and server actions separately, and each
// bundle gets its own copy of this module. A module-level flag set by register() stayed false in the copy server
// actions use, so their errors were never reported.
const flag = globalThis as typeof globalThis & { __tebbdeskMonitoring?: boolean };

/** Removes everything that could hold personal or clinical data from an event. Exported for the test. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  delete scrubbed.request;
  delete scrubbed.user;
  delete scrubbed.breadcrumbs;
  delete scrubbed.extra;
  delete scrubbed.contexts;
  delete scrubbed.server_name;
  delete scrubbed.message;
  delete scrubbed.logentry;
  if (scrubbed.exception?.values) {
    scrubbed.exception = {
      values: scrubbed.exception.values.map((v) => ({
        type: v.type,
        // The message is dropped: for a database error it contains the query and its values.
        value: v.type ?? "Error",
        stacktrace: v.stacktrace
          ? {
              frames: v.stacktrace.frames?.map((f) => ({
                ...f,
                vars: undefined,
                pre_context: undefined,
                context_line: undefined,
                post_context: undefined,
              })),
            }
          : undefined,
        mechanism: v.mechanism,
      })),
    };
  }
  return scrubbed;
}

export function startMonitoring(): boolean {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  if (flag.__tebbdeskMonitoring) return true;
  flag.__tebbdeskMonitoring = true;
  Sentry.initWithoutDefaultIntegrations({
    dsn,
    environment: process.env.APP_BASE_DOMAIN,
    dataCollection: { httpBodies: [] },
    tracesSampleRate: 0,
    integrations: [Sentry.dedupeIntegration(), Sentry.eventFiltersIntegration()],
    beforeSend: scrubEvent,
  });
  return true;
}

/**
 * Safe facts about a database error: the SQLSTATE code (42501 = permission denied, 23505 = duplicate…) and the
 * names of the table, column and constraint. Never the message or detail, which can hold the values. Drizzle wraps
 * the driver's error, so the cause is checked too. Exported for the test.
 */
export function dbErrorTags(error: unknown): Record<string, string> {
  const tags: Record<string, string> = {};
  for (let e: unknown = error, depth = 0; e && typeof e === "object" && depth < 3; depth++) {
    const r = e as Record<string, unknown>;
    const pick = (key: string, from: string) => {
      const v = r[from];
      if (typeof v === "string" && /^[\w.]{1,63}$/.test(v) && !tags[key]) tags[key] = v;
    };
    pick("db_code", "code");
    pick("db_table", "table_name");
    pick("db_column", "column_name");
    pick("db_constraint", "constraint_name");
    pick("db_routine", "routine");
    e = r.cause;
  }
  return tags;
}

/** Reports a caught error with a short label (an action or route name, never data). Always safe to call. */
export function captureError(error: unknown, label: string): void {
  try {
    if (!startMonitoring()) return;
    Sentry.withScope((scope) => {
      scope.setTag("where", label.slice(0, 80));
      for (const [k, v] of Object.entries(dbErrorTags(error))) scope.setTag(k, v);
      Sentry.captureException(error instanceof Error ? error : new Error("non-error thrown"));
    });
  } catch {
    // Monitoring must never break a request.
  }
}
