import { describe, expect, it } from "vitest";
import { renderReminder, savedReminderText, validateReminderText } from "./custom-text";

const vars = {
  patient: "ليلى",
  clinic: "عيادة سمايل",
  date: "٢٩/١١/٢٠٢٦",
  time: "١٠:٣٠ ص",
  doctor: "د. هبة",
};

describe("custom reminder text", () => {
  it("accepts the known placeholders and needs the date and time", () => {
    expect(validateReminderText("مرحبًا {patient}، موعدك {date} الساعة {time}")).toEqual({ ok: true });
    expect(validateReminderText("مرحبًا {patient}")).toEqual({ ok: false, error: "missing_date_time" });
    expect(validateReminderText("{date} {time} {phone}")).toEqual({
      ok: false,
      error: "unknown_placeholder",
    });
    expect(validateReminderText("   ")).toEqual({ ok: false, error: "empty" });
    expect(validateReminderText(`{date} {time} ${"ا".repeat(600)}`)).toEqual({
      ok: false,
      error: "too_long",
    });
  });

  it("refuses links", () => {
    expect(validateReminderText("{date} {time} https://example.com")).toEqual({
      ok: false,
      error: "has_link",
    });
    expect(validateReminderText("{date} {time} visit bit.link now")).toEqual({
      ok: false,
      error: "has_link",
    });
  });

  it("fills the placeholders in Arabic digits as given", () => {
    expect(renderReminder("{patient}: {date} {time} مع {doctor} في {clinic}", vars)).toBe(
      "ليلى: ٢٩/١١/٢٠٢٦ ١٠:٣٠ ص مع د. هبة في عيادة سمايل",
    );
  });

  it("reads only a valid saved text", () => {
    expect(savedReminderText({ reminderText: " {date} {time} " })).toBe("{date} {time}");
    expect(savedReminderText({ reminderText: "no placeholders" })).toBeNull();
    expect(savedReminderText({})).toBeNull();
    expect(savedReminderText(null)).toBeNull();
  });
});
