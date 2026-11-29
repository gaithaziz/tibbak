import type { OrderStatus } from "@/server/db/schema";

/** An order is overdue when its due date has passed and no result has been uploaded (shown amber). */
export function isOverdue(order: { status: OrderStatus; dueAt: Date | null }, now: Date): boolean {
  return (
    order.dueAt !== null &&
    order.dueAt.getTime() < now.getTime() &&
    (order.status === "requested" || order.status === "scheduled")
  );
}

export type FileKindLimit = { maxBytes: number };

const MB = 1024 * 1024;

/** Size caps per kind: photos are compressed in the browser, X-rays keep original quality (larger cap). */
export function maxBytesFor(kind: string, mime: string): number {
  if (kind === "xray") return 25 * MB;
  if (mime === "application/pdf") return 20 * MB;
  return 10 * MB;
}
