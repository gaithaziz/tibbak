import { exportMonthCsv, monthKeyOf } from "@/features/finance/service";
import { ForbiddenError } from "@/server/permissions/errors";
import { withTenant } from "@/server/db";
import { getStaffContext } from "@/server/session";

/** The month's takings and spending as CSV. Owner and accountant; the support view can't export. */
export async function GET(req: Request) {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok" || ctx.support) return new Response(null, { status: 403 });
  const month = monthKeyOf(new URL(req.url).searchParams.get("month") ?? undefined, new Date());
  try {
    const csv = await withTenant(ctx.clinic.id, (tx) =>
      exportMonthCsv(
        tx,
        { clinicId: ctx.clinic.id, userId: ctx.user.id, memberId: ctx.member.id, role: ctx.member.role },
        month,
      ),
    );
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="tebbdesk-${month}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof ForbiddenError) return new Response(null, { status: 403 });
    throw e;
  }
}
