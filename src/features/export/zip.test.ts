import { execFileSync, spawnSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import { ZipWriter } from "./zip";

const hasUnzip = spawnSync("unzip", ["-v"]).status === 0;

describe("csv", () => {
  it("quotes, escapes and defuses formulas; adds a BOM and CRLF", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell(null)).toBe("");
    expect(csvCell(new Date("2030-01-01T00:00:00Z"))).toBe("2030-01-01T00:00:00.000Z");
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
    const csv = toCsv(["x", "y"], [{ x: 1, y: "مرحبا" }]);
    expect(csv.startsWith("﻿x,y\r\n")).toBe(true);
    expect(csv.endsWith("1,مرحبا\r\n")).toBe(true);
  });
});

describe.skipIf(!hasUnzip)("zip writer", () => {
  it("writes a valid archive with buffers and streamed files, Arabic names included", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zip-test-"));
    try {
      const path = join(dir, "t.zip");
      const zip = new ZipWriter(createWriteStream(path));
      await zip.addBuffer("tables/patients.csv", Buffer.from("﻿id\r\n1\r\n"));
      const big = Buffer.alloc(300_000, 7);
      await zip.addStream(
        "files/1040/ملف.bin",
        Readable.from([big.subarray(0, 100_000), big.subarray(100_000)]),
      );
      await zip.addBuffer("empty.txt", Buffer.alloc(0));
      expect(zip.count).toBe(3);
      await zip.finish();
      // `unzip -t` checks every CRC and the directory.
      const out = execFileSync("unzip", ["-t", path], { encoding: "utf8" });
      expect(out).toContain("No errors detected");
      expect(out).toContain("tables/patients.csv");
      const extracted = execFileSync("unzip", ["-p", path, "tables/patients.csv"]);
      expect(extracted.toString("utf8")).toBe("﻿id\r\n1\r\n");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
