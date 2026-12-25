import { expect, it, vi } from "vitest";
import { searchPlaces } from "./place-index.ts";
import { labelOf, readLocation } from "./read-location.ts";

// Git on Windows can check the data out with Windows line endings.
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, readFileSync: (file: string) => fs.readFileSync(file, "utf8").replace(/\r?\n/g, "\r\n") };
});

it("reads the place data with Windows line endings", () => {
  expect(searchPlaces("melbourne")[0].label).toBe("Melbourne, Victoria, Australia");
  expect(searchPlaces("uk")[0].label).toBe("United Kingdom");
  expect(readLocation("Melbourne, VIC").map(labelOf)).toEqual(["Melbourne, Victoria, Australia"]);
});
