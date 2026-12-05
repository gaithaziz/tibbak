import type { ErrorEvent } from "@sentry/node";
import { describe, expect, it } from "vitest";
import { dbErrorTags, scrubEvent } from "./monitoring";

describe("scrubEvent", () => {
  const dirty = {
    type: "error",
    message: "Failed query: select * from patients where phone = $1 params: +962791234567",
    request: {
      url: "https://smile.tebbdesk.com/patients/abc",
      headers: { cookie: "tebbak.session_token=secret" },
    },
    user: { email: "heba@smile.test", ip_address: "1.2.3.4" },
    breadcrumbs: [{ message: "fetch /api/patients?q=ليث" }],
    extra: { note: "ليث العمري" },
    contexts: { device: { name: "x" } },
    server_name: "srv-123",
    tags: { where: "patients" },
    exception: {
      values: [
        {
          type: "DrizzleQueryError",
          value: "Failed query: insert into patients (name_ar) values ($1) params: ليث العمري",
          stacktrace: {
            frames: [
              {
                filename: "src/features/patients/service.ts",
                lineno: 10,
                vars: { name: "ليث" },
                context_line: "const name = 'ليث'",
              },
            ],
          },
        },
      ],
    },
  } as unknown as ErrorEvent;

  it("keeps the error type, stack location and label, and nothing a patient could be found in", () => {
    const clean = scrubEvent(dirty);
    const json = JSON.stringify(clean);
    for (const secret of ["ليث", "962791234567", "heba@smile.test", "session_token", "srv-123", "1.2.3.4"])
      expect(json).not.toContain(secret);
    expect(clean.exception?.values?.[0]).toMatchObject({
      type: "DrizzleQueryError",
      value: "DrizzleQueryError",
    });
    expect(clean.exception?.values?.[0].stacktrace?.frames?.[0]).toMatchObject({
      filename: "src/features/patients/service.ts",
      lineno: 10,
    });
    expect(clean.tags).toEqual({ where: "patients" });
  });
});

describe("dbErrorTags", () => {
  it("keeps the code and names from a wrapped database error, never the message or values", () => {
    const driver = Object.assign(new Error("permission denied for table branches"), {
      code: "42501",
      table_name: "branches",
      detail: "Key (phone)=(+962791234567) already exists.",
    });
    const wrapped = new Error("Failed query: insert into branches … params: عيادة", { cause: driver });
    expect(dbErrorTags(wrapped)).toEqual({ db_code: "42501", db_table: "branches" });
  });

  it("ignores anything that isn't a plain identifier", () => {
    const err = Object.assign(new Error("x"), { code: "a b; drop", column_name: "+962791234567" });
    expect(dbErrorTags(err)).toEqual({});
  });
});
