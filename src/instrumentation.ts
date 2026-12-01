import type { Instrumentation } from "next";

/** Runs once when the server starts. Starts error reporting and the background jobs (Node runtime only; never in tests or the edge). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV === "test") return;
  const { captureError, startMonitoring } = await import("@/server/monitoring");
  startMonitoring();
  try {
    const { startJobs } = await import("@/server/jobs");
    await startJobs();
  } catch (error) {
    // The web app keeps working without jobs; the log names only the error type (no data).
    console.error("background jobs did not start:", error instanceof Error ? error.name : "unknown");
    captureError(error, "jobs.start");
  }
}

/** Errors thrown while rendering a page or running a route handler. The label is the route template, never the address. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { captureError } = await import("@/server/monitoring");
  captureError(error, `${context.routeType}:${context.routePath}`);
};
