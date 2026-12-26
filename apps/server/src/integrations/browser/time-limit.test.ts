import { expect, it } from "vitest";
import { withLimit } from "./time-limit.ts";

it("passes on the result or the problem, and ends what never answers", async () => {
  await expect(withLimit(1000, "read", Promise.resolve(1))).resolves.toBe(1);
  await expect(withLimit(1000, "read", Promise.reject(new Error("gone")))).rejects.toThrow("gone");
  await expect(withLimit(10, "read", new Promise(() => {}))).rejects.toThrow(/did not answer in time \(read\)/);
});
