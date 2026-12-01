import { describe, expect, it } from "vitest";
import { clientIpFrom } from "./client-ip";

const h = (v: Record<string, string>) => new Headers(v);

describe("clientIpFrom", () => {
  it("takes the entry our own proxy appended, counted from the right", () => {
    expect(clientIpFrom(h({ "x-forwarded-for": "198.51.100.7" }), 1)).toBe("198.51.100.7");
    expect(clientIpFrom(h({ "x-forwarded-for": "198.51.100.7, 10.0.0.2" }), 2)).toBe("198.51.100.7");
  });

  it("ignores addresses the visitor put on the left", () => {
    expect(clientIpFrom(h({ "x-forwarded-for": "203.0.113.99, 198.51.100.7" }), 1)).toBe("198.51.100.7");
    expect(clientIpFrom(h({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 198.51.100.7" }), 1)).toBe("198.51.100.7");
  });

  it("does not trust cf-connecting-ip or x-real-ip", () => {
    expect(clientIpFrom(h({ "cf-connecting-ip": "203.0.113.5", "x-real-ip": "203.0.113.6" }), 1)).toBe(
      "unknown",
    );
    expect(clientIpFrom(h({ "cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "198.51.100.7" }), 1)).toBe(
      "198.51.100.7",
    );
  });

  it("is unknown when there is nothing usable", () => {
    expect(clientIpFrom(h({}), 1)).toBe("unknown");
    expect(clientIpFrom(h({ "x-forwarded-for": "not-an-ip" }), 1)).toBe("unknown");
    expect(clientIpFrom(h({ "x-forwarded-for": "198.51.100.7" }), 2)).toBe("unknown");
    expect(clientIpFrom(h({ "x-forwarded-for": "198.51.100.7" }), 0)).toBe("unknown");
  });

  it("accepts IPv6", () => {
    expect(clientIpFrom(h({ "x-forwarded-for": "2001:db8::1" }), 1)).toBe("2001:db8::1");
  });
});
