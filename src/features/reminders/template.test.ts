import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { whatsappLink } from "./template";

describe("whatsappLink", () => {
  it("uses digits only and encodes the Arabic text", () => {
    const link = whatsappLink("+962791234567", "مرحبًا ليث، موعدك ٢٩/١١/٢٠٢٦ الساعة ١٠:٣٠ ص");
    const url = new URL(link);
    expect(url.origin + url.pathname).toBe("https://wa.me/962791234567");
    expect(url.searchParams.get("text")).toBe("مرحبًا ليث، موعدك ٢٩/١١/٢٠٢٦ الساعة ١٠:٣٠ ص");
  });
});

describe("reminder template", () => {
  it("has the same variables in both languages and none unknown", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const allowed = ["clinic", "date", "doctor", "patient", "time"];
    expect(vars(ar.Reminders.template)).toEqual(allowed);
    expect(vars(en.Reminders.template)).toEqual(allowed);
  });
  it("shows the date numerically (no month names) in the Arabic template", () => {
    expect(ar.Reminders.template).not.toMatch(/يناير|فبراير|مارس|نوفمبر|ديسمبر/);
  });
});
