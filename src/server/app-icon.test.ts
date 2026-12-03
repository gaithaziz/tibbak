import { beforeEach, describe, expect, it, vi } from "vitest";

const state: { clinic: Record<string, unknown> | null; bytes: Uint8Array | null } = {
  clinic: null,
  bytes: null,
};
vi.mock("@/server/tenant", () => ({ getCurrentClinic: async () => state.clinic }));
vi.mock("@/server/storage", () => ({
  isStorageConfigured: () => true,
  getObjectBytes: async () => state.bytes,
}));

const { appIdentity } = await import("./app-icon");

// A 2×1 PNG header is enough: the code reads the signature and the IHDR width and height.
const PNG_2x1 = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 2, 0, 0, 0, 1,
]);
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

const clinic = { nameAr: "عيادة سمايل", brandColor: "#0F5E58", logoKey: "clinics/x/logo/y.png" };

describe("app identity per address", () => {
  beforeEach(() => {
    state.clinic = null;
    state.bytes = null;
  });

  it("admin and root addresses get TebbDesk", async () => {
    const app = await appIdentity();
    expect(app.name).toContain("TebbDesk");
    expect(app.image.isClinicLogo).toBe(false);
  });

  it("a clinic gets its name and colour, and its logo when it has a PNG or JPEG one", async () => {
    state.clinic = clinic;
    state.bytes = PNG_2x1;
    const app = await appIdentity();
    expect(app.name).toBe("عيادة سمايل");
    expect(app.shortName).toBe("سمايل");
    expect(app.themeColor.toLowerCase()).toBe("#0f5e58");
    expect(app.image.isClinicLogo).toBe(true);
    expect(app.image.aspect).toBe(2);
    expect(app.image.src.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("falls back to TebbDesk's mark without a logo or with a WebP one", async () => {
    state.clinic = { ...clinic, logoKey: null };
    expect((await appIdentity()).image.isClinicLogo).toBe(false);
    state.clinic = clinic;
    state.bytes = WEBP;
    const app = await appIdentity();
    expect(app.name).toBe("عيادة سمايل");
    expect(app.image.isClinicLogo).toBe(false);
  });
});
