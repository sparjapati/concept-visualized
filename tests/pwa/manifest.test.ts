import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

const PUBLIC = path.resolve(__dirname, "../../public");

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string): string {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString("ascii")).toBe("PNG");
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
}

describe("web app manifest", () => {
  const m = manifest();

  it("meets Chrome's install criteria: a name, a start URL and a standalone display", () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
  });

  it("has 192px and 512px icons, plus maskable ones for Android's icon shapes", () => {
    const icons = m.icons ?? [];
    for (const purpose of ["any", "maskable"]) {
      const sizes = icons.filter((i) => i.purpose === purpose).map((i) => i.sizes);
      expect(sizes, purpose).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    }
  });

  it("points every icon at a real PNG of the stated size", () => {
    for (const icon of m.icons ?? []) {
      expect(pngSize(path.join(PUBLIC, icon.src)), icon.src).toBe(icon.sizes);
    }
  });
});
