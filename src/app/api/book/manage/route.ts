import { z } from "zod";
import { allow, clientIp, rateKey } from "@/features/booking/rate-limit";
import { clinicOf, reply, sameOrigin } from "@/features/booking/public-api";
import { cancelByToken, changeByToken } from "@/features/booking/service";
import { db, withTenant } from "@/server/db";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), token: z.string().max(80) }),
  z.object({
    action: z.literal("change"),
    token: z.string().max(80),
    startsAt: z.iso.datetime(),
    practitionerId: z.uuid().nullish(),
  }),
]);

const STATUS: Record<string, number> = { not_found: 404, too_late: 409, slot_taken: 409 };

/** Public: the patient changes or cancels through their link. The link's secret is the credential; attempts are rate limited. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return reply({ ok: false, error: "forbidden" }, 403);
  const clinic = await clinicOf(req);
  if (!clinic) return reply({ ok: false, error: "not_found" }, 404);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: "invalid" }, 400);
  if (!(await allow(db(), rateKey("book:manage", clientIp(req.headers)), 30, 3600)))
    return reply({ ok: false, error: "rate_limited" }, 429);
  const res = await withTenant(clinic.id, (tx) =>
    parsed.data.action === "cancel"
      ? cancelByToken(tx, clinic, parsed.data.token)
      : changeByToken(
          tx,
          clinic,
          parsed.data.token,
          new Date(parsed.data.startsAt),
          parsed.data.practitionerId ?? null,
        ),
  );
  if (!res.ok) return reply({ ok: false, error: res.error }, STATUS[res.error] ?? 400);
  return reply({ ok: true });
}
