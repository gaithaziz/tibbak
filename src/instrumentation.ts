/** Runs once when the server starts. Starts the background jobs (Node runtime only; never in tests or the edge). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV === "test") return;
  try {
    const { startJobs } = await import("@/server/jobs");
    await startJobs();
  } catch (error) {
    // The web app keeps working without jobs; the log names only the error type (no data).
    console.error("background jobs did not start:", error instanceof Error ? error.name : "unknown");
  }
}
