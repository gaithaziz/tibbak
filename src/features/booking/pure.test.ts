import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl } from "./ics";
import { rateKey } from "./rate-limit";
import { bookingSettings, DEFAULT_BOOKING } from "./settings";
import { turnstileMode } from "./turnstile";

describe("booking settings", () => {
  it("defaults to off, 2h notice, 30 days, approval required", () => {
    expect(bookingSettings({})).toEqual(DEFAULT_BOOKING);
    expect(bookingSettings(null)).toEqual(DEFAULT_BOOKING);
    expect(DEFAULT_BOOKING).toMatchObject({
      enabled: false,
      minNoticeMin: 120,
      horizonDays: 30,
      requireApproval: true,
    });
  });
  it("clamps and ignores junk, and auto-confirm is opt-in", () => {
    const s = bookingSettings({
      booking: {
        enabled: true,
        minNoticeMin: -5,
        horizonDays: 9999,
        bufferMin: "x",
        requireApproval: false,
        practitionerIds: ["a", 3],
      },
    });
    expect(s).toMatchObject({
      enabled: true,
      minNoticeMin: 0,
      horizonDays: 90,
      bufferMin: 0,
      requireApproval: false,
      practitionerIds: null,
    });
    expect(bookingSettings({ booking: { requireApproval: "no" } }).requireApproval).toBe(true);
  });
});

describe("rate keys", () => {
  it("are stable, scoped, and never contain the value", () => {
    const k = rateKey("book:phone", "+962791234567", "secret-secret-secret-secret-12345");
    expect(k).toBe(rateKey("book:phone", "+962791234567", "secret-secret-secret-secret-12345"));
    expect(k).not.toContain("962");
    expect(k).not.toBe(rateKey("book:ip", "+962791234567", "secret-secret-secret-secret-12345"));
    expect(k.startsWith("book:phone:")).toBe(true);
  });
});

describe("turnstile mode", () => {
  const env = (o: object) => ({ NODE_ENV: "development", ...o }) as Parameters<typeof turnstileMode>[0];
  it("is required with both keys, skipped in dev, closed in production", () => {
    expect(turnstileMode(env({ TURNSTILE_SECRET: "s", TURNSTILE_SITE_KEY: "k" }))).toBe("required");
    expect(turnstileMode(env({}))).toBe("skip");
    expect(turnstileMode(env({ NODE_ENV: "production" }))).toBe("closed");
    expect(turnstileMode(env({ NODE_ENV: "production", TURNSTILE_SECRET: "s" }))).toBe("closed");
  });
});

describe("ics", () => {
  const ics = buildIcs({
    uid: "abc",
    start: new Date("2030-01-06T07:30:00Z"),
    end: new Date("2030-01-06T08:00:00Z"),
    title: "موعد, عيادة; سمايل",
    location: "عمّان\nشارع",
    now: new Date("2030-01-01T00:00:00Z"),
  });
  it("is a valid VEVENT in UTC with CRLF lines", () => {
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("DTSTART:20300106T073000Z\r\n");
    expect(ics).toContain("DTEND:20300106T080000Z\r\n");
    expect(ics).toContain("DTSTAMP:20300101T000000Z\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
  it("escapes commas, semicolons and newlines", () => {
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("SUMMARY:موعد\\, عيادة\\; سمايل");
    expect(unfolded).toContain("LOCATION:عمّان\\nشارع");
  });
  it("builds a Google Calendar link with the same times in UTC, for Android", () => {
    const url = new URL(
      googleCalendarUrl({
        start: new Date("2030-01-06T07:30:00Z"),
        end: new Date("2030-01-06T08:00:00Z"),
        title: "عيادة سمايل · كشف",
        location: "عمّان",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("dates")).toBe("20300106T073000Z/20300106T080000Z");
    expect(url.searchParams.get("text")).toBe("عيادة سمايل · كشف");
    expect(url.searchParams.get("location")).toBe("عمّان");
  });
});
