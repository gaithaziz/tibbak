import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/server/permissions/errors";

const ctx = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/server/session", () => ({ getStaffContext: async () => ctx.current }));

import { runStaff } from "./action";

const ok = (status: string) => ({
  kind: "ok",
  clinic: { id: "c1", status },
  user: { id: "u1" },
  member: { id: "m1", role: "receptionist", discountLimitPct: null },
});

describe("runStaff", () => {
  beforeEach(() => {
    ctx.current = ok("active");
  });

  it("refuses everyone who isn't a signed-in member", async () => {
    ctx.current = { kind: "signed_out" };
    expect(await runStaff("t", async () => ({ ok: true }))).toEqual({ ok: false, error: "signed_out" });
  });

  it("runs writes and reads for an active clinic", async () => {
    expect(await runStaff("t", async (a) => ({ ok: true, who: a.memberId }))).toEqual({
      ok: true,
      who: "m1",
    });
  });

  it("blocks writes but not reads while the clinic is read-only", async () => {
    ctx.current = ok("read_only");
    const fn = vi.fn(async () => ({ ok: true }));
    expect(await runStaff("t", fn)).toEqual({ ok: false, error: "read_only" });
    expect(fn).not.toHaveBeenCalled();
    expect(await runStaff("t", fn, { write: false })).toEqual({ ok: true });
  });

  it("turns ForbiddenError into 'forbidden' and hides other errors", async () => {
    expect(
      await runStaff("t", async () => {
        throw new ForbiddenError();
      }),
    ).toEqual({ ok: false, error: "forbidden" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await runStaff("t", async () => {
        throw new Error("boom with patient data");
      }),
    ).toEqual({ ok: false, error: "unknown" });
    expect(JSON.stringify(spy.mock.calls)).not.toContain("patient data");
    spy.mockRestore();
  });
});
