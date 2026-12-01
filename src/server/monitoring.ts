import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";

/**
 * Error reporting to Sentry (docs/ARCHITECTURE.md › Monitoring). Off unless SENTRY_DSN is set. Server side only, and
 * deliberately thin: no automatic request, console or breadcrumb capture, no tracing. Patient data must never reach
 * Sentry, and database errors carry query parameters in their messages, so an event keeps only the error TYPE, the
 * stack and a short context label: the message, request, user, breadcrumbs, extra data and host name are all removed.
 */
let started = false;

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

export function startMonitoring(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn || started) return;
  started = true;
  Sentry.initWithoutDefaultIntegrations({
    dsn,
    environment: process.env.APP_BASE_DOMAIN,
    dataCollection: { httpBodies: [] },
    tracesSampleRate: 0,
    integrations: [Sentry.dedupeIntegration(), Sentry.eventFiltersIntegration()],
    beforeSend: scrubEvent,
  });
}

/** Reports a caught error with a short label (an action or route name, never data). Always safe to call. */
export function captureError(error: unknown, label: string): void {
  if (!started) return;
  try {
    Sentry.withScope((scope) => {
      scope.setTag("where", label.slice(0, 80));
      Sentry.captureException(error instanceof Error ? error : new Error("non-error thrown"));
    });
  } catch {
    // Monitoring must never break a request.
  }
}
